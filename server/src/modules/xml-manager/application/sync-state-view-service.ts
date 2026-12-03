import { and, asc, count, eq, gt, inArray, lte, ne, sql } from 'drizzle-orm';
import type { Clock } from '../../../shared/clock.js';
import type { AppConfig } from '../../../shared/config/env.js';
import type { Database } from '../../../shared/db/client.js';
import { getCompanyForTenant } from '../../../shared/companies/company-service.js';
import { decideQuota } from '../domain/quota.js';
import type { SyncStatus } from '../domain/sync-state.js';
import { xmRecoveryQueue, xmSefazRequests, xmSyncState } from '../infra/tables.js';

export interface RecoveryProgress {
  done: number;
  total: number;
  targetNsu: number | null;
}

export interface SyncStateView {
  companyId: string;
  status: SyncStatus;
  pauseReason: string | null;
  resumeStatus: SyncStatus | null;
  localUltNsu: number;
  maxNsu: number | null;
  distNotBefore: string | null;
  lockedUntil: string | null;
  backoffUntil: string | null;
  lastCStat: string | null;
  lastXMotivo: string | null;
  lastSuccessAt: string | null;
  quota: { used: number; limit: number; retryAt: string | null };
  recovery: RecoveryProgress;
  initialNsuEditable: boolean;
}

const WINDOW_MS = 60 * 60_000;
const iso = (d: Date | null): string | null => d?.toISOString() ?? null;

/** Recovery progress per company: queue items with localUltNsu < nsu <= target. */
export async function recoveryProgress(
  db: Database,
  tenantId: string,
  companyIds: string[],
): Promise<Map<string, RecoveryProgress>> {
  const out = new Map<string, RecoveryProgress>();
  if (companyIds.length === 0) return out;
  const states = await db
    .select({
      companyId: xmSyncState.companyId,
      localUltNsu: xmSyncState.localUltNsu,
      target: xmSyncState.recoveryTargetNsu,
    })
    .from(xmSyncState)
    .where(and(eq(xmSyncState.tenantId, tenantId), inArray(xmSyncState.companyId, companyIds)));
  for (const s of states) {
    if (s.target === null) {
      out.set(s.companyId, { done: 0, total: 0, targetNsu: null });
      continue;
    }
    const [row] = await db
      .select({
        total: count(),
        done: sql<number>`count(*) filter (where ${ne(xmRecoveryQueue.status, 'PENDING')})`.mapWith(
          Number,
        ),
      })
      .from(xmRecoveryQueue)
      .where(
        and(
          eq(xmRecoveryQueue.tenantId, tenantId),
          eq(xmRecoveryQueue.companyId, s.companyId),
          gt(xmRecoveryQueue.nsu, s.localUltNsu),
          lte(xmRecoveryQueue.nsu, s.target),
        ),
      );
    out.set(s.companyId, { done: row?.done ?? 0, total: row?.total ?? 0, targetNsu: s.target });
  }
  return out;
}

export class SyncStateViewService {
  constructor(private readonly deps: { db: Database; clock: Clock; config: AppConfig }) {}

  async getView(tenantId: string, companyId: string): Promise<SyncStateView> {
    const { db, clock, config } = this.deps;
    const company = await getCompanyForTenant(db, tenantId, companyId);
    const now = clock.now();
    const [state] = await db
      .select()
      .from(xmSyncState)
      .where(and(eq(xmSyncState.tenantId, tenantId), eq(xmSyncState.companyId, companyId)))
      .limit(1);

    const windowStart = new Date(now.getTime() - WINDOW_MS);
    const counted = await db
      .select({ startedAt: xmSefazRequests.startedAt })
      .from(xmSefazRequests)
      .where(
        and(
          eq(xmSefazRequests.tenantId, tenantId),
          eq(xmSefazRequests.companyId, companyId),
          inArray(xmSefazRequests.queryType, ['CONS_NSU', 'CONS_CH_NFE']),
          gt(xmSefazRequests.startedAt, windowStart),
        ),
      )
      .orderBy(asc(xmSefazRequests.startedAt));
    const quota = decideQuota(
      counted.map((r) => r.startedAt),
      config.pointQuotaPerHour,
      now,
    );
    const [anyRequest] = await db
      .select({ id: xmSefazRequests.id })
      .from(xmSefazRequests)
      .where(and(eq(xmSefazRequests.tenantId, tenantId), eq(xmSefazRequests.companyId, companyId)))
      .limit(1);

    const recovery = (await recoveryProgress(db, tenantId, [companyId])).get(companyId) ?? {
      done: 0,
      total: 0,
      targetNsu: null,
    };
    return {
      companyId,
      status: state?.status ?? 'ACTIVE',
      pauseReason: state?.pauseReason ?? null,
      resumeStatus: state?.resumeStatus ?? null,
      localUltNsu: state?.localUltNsu ?? company.initialUltNsu,
      maxNsu: state?.maxNsu ?? null,
      distNotBefore: iso(state?.distNotBefore ?? null),
      lockedUntil: iso(state?.lockedUntil ?? null),
      backoffUntil: iso(state?.backoffUntil ?? null),
      lastCStat: state?.lastCstat ?? null,
      lastXMotivo: state?.lastXmotivo ?? null,
      lastSuccessAt: iso(state?.lastSuccessAt ?? null),
      quota: {
        used: quota.used,
        limit: quota.limit,
        retryAt: quota.allowed ? null : iso(quota.retryAt),
      },
      recovery,
      initialNsuEditable: anyRequest === undefined,
    };
  }
}
