import { type SQL, sql } from 'drizzle-orm';
import type { Clock } from '../../../shared/clock.js';
import { getCompanyForTenant } from '../../../shared/companies/company-service.js';
import type { Database } from '../../../shared/db/client.js';
import type { QueryType, RequestOrigin } from '../domain/document-types.js';
import { dayRangeSaoPaulo } from '../domain/period.js';
import type { SyncStatus } from '../domain/sync-state.js';
import type { DocumentListItem } from '../infra/document-repo.js';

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
      daily: [],
      companies: [],
      latestEvents: [],
      latestDocuments: [],
    };
  }
}
