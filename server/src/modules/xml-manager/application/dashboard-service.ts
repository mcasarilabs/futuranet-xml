import { type SQL, sql } from 'drizzle-orm';
import type { Clock } from '../../../shared/clock.js';
import { getCompanyForTenant } from '../../../shared/companies/company-service.js';
import type { Database } from '../../../shared/db/client.js';
import type { QueryType, RequestOrigin } from '../domain/document-types.js';
import { dayRangeSaoPaulo, daysInRange } from '../domain/period.js';
import type { SyncStatus } from '../domain/sync-state.js';
import { DocumentRepo, type DocumentListItem } from '../infra/document-repo.js';
import { recoveryProgress } from './sync-state-view-service.js';

export interface DashboardQuery {
  companyId?: string;
  fromDay: string;
  toDay: string;
}

export interface DashboardCompanyRow {
  companyId: string;
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  isHeadOffice: boolean;
  status: SyncStatus;
  pauseReason: string | null;
  lockedUntil: string | null;
  backoffUntil: string | null;
  distNotBefore: string | null;
  lastSuccessAt: string | null;
  recovery: { done: number; total: number };
}

export interface DashboardView {
  period: { fromDay: string; toDay: string };
  kpis: {
    received: { count: number; previousCount: number; changePct: number | null };
    totalValue: { amount: string; nfeCount: number };
    recoveryPending: number;
    sefaz: {
      successRate24h: number | null;
      ok24h: number;
      total24h: number;
      lastCompletedAt: string | null;
    };
  };
  sefazHealth: 'OPERATIONAL' | 'UNSTABLE' | 'UNAVAILABLE' | null;
  daily: { day: string; procNfe: number; others: number }[];
  companies: DashboardCompanyRow[];
  latestEvents: {
    at: string;
    companyId: string;
    queryType: QueryType;
    origin: RequestOrigin;
    cStat: string | null;
  }[];
  latestDocuments: DocumentListItem[];
}

const HOUR_MS = 60 * 60 * 1000;

export class DashboardService {
  constructor(private readonly deps: { db: Database; clock: Clock }) {}

  private async rows<T>(query: SQL): Promise<T[]> {
    const res = await this.deps.db.execute(query);
    return res.rows as T[];
  }

  async get(tenantId: string, q: DashboardQuery): Promise<DashboardView> {
    const { clock } = this.deps;
    if (q.companyId) await getCompanyForTenant(this.deps.db, tenantId, q.companyId);
    const { from, to } = dayRangeSaoPaulo(q.fromDay, q.toDay);
    const prevFrom = new Date(from.getTime() - (to.getTime() - from.getTime()));
    const now = clock.now();
    const iso = (d: Date) => d.toISOString();
    const companyDoc = q.companyId ? sql`and d.company_id = ${q.companyId}::uuid` : sql``;
    const companyReq = q.companyId ? sql`and r.company_id = ${q.companyId}::uuid` : sql``;
    const companyRec = q.companyId ? sql`and r.company_id = ${q.companyId}::uuid` : sql``;

    const [received] = await this.rows<{ cur: number; prev: number }>(sql`
      select
        count(*) filter (where d.created_at >= ${iso(from)}::timestamptz and d.created_at < ${iso(to)}::timestamptz)::int as cur,
        count(*) filter (where d.created_at >= ${iso(prevFrom)}::timestamptz and d.created_at < ${iso(from)}::timestamptz)::int as prev
      from xm_documents d join companies c on c.id = d.company_id
      where c.tenant_id = ${tenantId}::uuid ${companyDoc}`);
    const count = received?.cur ?? 0;
    const previousCount = received?.prev ?? 0;
    const changePct =
      previousCount === 0
        ? null
        : Math.round(((count - previousCount) / previousCount) * 1000) / 10;

    const [value] = await this.rows<{ amount: string; nfe_count: number }>(sql`
      with nfe as (
        select distinct on (d.ch_nfe) d.ch_nfe, d.v_nf
        from xm_documents d join companies c on c.id = d.company_id
        where c.tenant_id = ${tenantId}::uuid ${companyDoc}
          and d.doc_type in ('PROC_NFE','RES_NFE') and d.ch_nfe is not null
          and d.dh_emi >= ${iso(from)}::timestamptz and d.dh_emi < ${iso(to)}::timestamptz
        order by d.ch_nfe, (d.doc_type = 'PROC_NFE') desc
      )
      select coalesce(sum(v_nf),0)::numeric(15,2)::text as amount, count(*)::int as nfe_count from nfe
      where ch_nfe not in (
        select d2.ch_nfe from xm_documents d2 join companies c2 on c2.id = d2.company_id
        where c2.tenant_id = ${tenantId}::uuid and d2.c_sit_nfe in (2,3) and d2.ch_nfe is not null)`);

    const [pending] = await this.rows<{ n: number }>(sql`
      select count(*)::int as n from xm_recovery_queue r join companies c on c.id = r.company_id
      where c.tenant_id = ${tenantId}::uuid and r.status = 'PENDING' ${companyRec}`);

    const [s24] = await this.rows<{ ok: number; total: number }>(sql`
      select
        count(*) filter (where r.status = 'COMPLETED' and coalesce(r.c_stat,'') not in ('108','109'))::int as ok,
        count(*) filter (where r.status in ('COMPLETED','TRANSPORT_ERROR'))::int as total
      from xm_sefaz_requests r join companies c on c.id = r.company_id
      where c.tenant_id = ${tenantId}::uuid ${companyReq}
        and r.started_at > ${iso(new Date(now.getTime() - 24 * HOUR_MS))}::timestamptz
        and r.started_at <= ${iso(now)}::timestamptz`);
    const [lastDone] = await this.rows<{ at: Date | null }>(sql`
      select max(r.finished_at) as at
      from xm_sefaz_requests r join companies c on c.id = r.company_id
      where c.tenant_id = ${tenantId}::uuid ${companyReq} and r.status = 'COMPLETED'`);
    const ok24h = s24?.ok ?? 0;
    const total24h = s24?.total ?? 0;

    const [health] = await this.rows<{ total: number; failed: number }>(sql`
      select
        count(*)::int as total,
        count(*) filter (where r.status = 'TRANSPORT_ERROR' or r.c_stat in ('108','109'))::int as failed
      from xm_sefaz_requests r join companies c on c.id = r.company_id
      where c.tenant_id = ${tenantId}::uuid ${companyReq}
        and r.status in ('COMPLETED','TRANSPORT_ERROR')
        and r.started_at > ${iso(new Date(now.getTime() - 15 * 60 * 1000))}::timestamptz
        and r.started_at <= ${iso(now)}::timestamptz`);
    let sefazHealth: DashboardView['sefazHealth'] = null;
    if (health && health.total > 0) {
      sefazHealth =
        health.failed === health.total
          ? 'UNAVAILABLE'
          : health.failed > 0
            ? 'UNSTABLE'
            : 'OPERATIONAL';
    }

    return {
      period: { fromDay: q.fromDay, toDay: q.toDay },
      kpis: {
        received: { count, previousCount, changePct },
        totalValue: { amount: value?.amount ?? '0.00', nfeCount: value?.nfe_count ?? 0 },
        recoveryPending: pending?.n ?? 0,
        sefaz: {
          successRate24h: total24h === 0 ? null : Math.round((ok24h / total24h) * 10000) / 10000,
          ok24h,
          total24h,
          lastCompletedAt: lastDone?.at ? new Date(lastDone.at).toISOString() : null,
        },
      },
      sefazHealth,
      daily: await this.daily(tenantId, q, companyDoc),
      companies: await this.companyRows(tenantId, q.companyId),
      latestEvents: await this.latestEvents(tenantId, companyReq),
      latestDocuments: (
        await new DocumentRepo(this.deps.db).search(
          tenantId,
          { companyId: q.companyId, sort: 'createdAt' },
          1,
          10,
        )
      ).items,
    };
  }

  private async daily(tenantId: string, q: DashboardQuery, companyDoc: SQL) {
    const { from, to } = dayRangeSaoPaulo(q.fromDay, q.toDay);
    const rows = await this.rows<{ day: string; proc: number; others: number }>(sql`
      select to_char(d.created_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as day,
        count(*) filter (where d.doc_type = 'PROC_NFE')::int as proc,
        count(*) filter (where d.doc_type <> 'PROC_NFE')::int as others
      from xm_documents d join companies c on c.id = d.company_id
      where c.tenant_id = ${tenantId}::uuid ${companyDoc}
        and d.created_at >= ${from.toISOString()}::timestamptz and d.created_at < ${to.toISOString()}::timestamptz
      group by 1`);
    const byDay = new Map(rows.map((r) => [r.day, r]));
    return daysInRange(q.fromDay, q.toDay).map((day) => ({
      day,
      procNfe: byDay.get(day)?.proc ?? 0,
      others: byDay.get(day)?.others ?? 0,
    }));
  }

  private async companyRows(tenantId: string, companyId?: string): Promise<DashboardCompanyRow[]> {
    const only = companyId ? sql`and c.id = ${companyId}::uuid` : sql``;
    const rows = await this.rows<{
      id: string;
      cnpj: string;
      legal_name: string;
      trade_name: string | null;
      head: boolean;
      status: SyncStatus | null;
      pause_reason: string | null;
      locked_until: Date | null;
      backoff_until: Date | null;
      dist_not_before: Date | null;
      last_success_at: Date | null;
    }>(sql`
      select c.id, c.cnpj, c.legal_name, c.trade_name,
        coalesce(c.is_head_office, substring(c.cnpj from 9 for 4) = '0001') as head,
        s.status, s.pause_reason, s.locked_until, s.backoff_until, s.dist_not_before, s.last_success_at
      from companies c left join xm_sync_state s on s.company_id = c.id
      where c.tenant_id = ${tenantId}::uuid ${only}
      order by coalesce(c.is_head_office, substring(c.cnpj from 9 for 4) = '0001') desc, c.cnpj`);
    const progress = await recoveryProgress(
      this.deps.db,
      tenantId,
      rows.map((r) => r.id),
    );
    const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
    return rows.map((r) => ({
      companyId: r.id,
      cnpj: r.cnpj,
      legalName: r.legal_name,
      tradeName: r.trade_name,
      isHeadOffice: r.head,
      status: r.status ?? 'ACTIVE',
      pauseReason: r.pause_reason,
      lockedUntil: iso(r.locked_until),
      backoffUntil: iso(r.backoff_until),
      distNotBefore: iso(r.dist_not_before),
      lastSuccessAt: iso(r.last_success_at),
      recovery: {
        done: progress.get(r.id)?.done ?? 0,
        total: progress.get(r.id)?.total ?? 0,
      },
    }));
  }

  private async latestEvents(
    tenantId: string,
    companyReq: SQL,
  ): Promise<DashboardView['latestEvents']> {
    const rows = await this.rows<{
      at: Date;
      company_id: string;
      query_type: QueryType;
      origin: RequestOrigin;
      c_stat: string | null;
    }>(sql`
      select r.finished_at as at, r.company_id, r.query_type, r.origin, r.c_stat
      from xm_sefaz_requests r join companies c on c.id = r.company_id
      where c.tenant_id = ${tenantId}::uuid ${companyReq}
        and r.status in ('COMPLETED','TRANSPORT_ERROR') and r.finished_at is not null
      order by r.finished_at desc limit 3`);
    return rows.map((r) => ({
      at: new Date(r.at).toISOString(),
      companyId: r.company_id,
      queryType: r.query_type,
      origin: r.origin,
      cStat: r.c_stat,
    }));
  }
}
