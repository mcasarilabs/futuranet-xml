import { and, asc, eq, lte, sql } from 'drizzle-orm';
import type { Database } from '../../../shared/db/client.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import { xmRecoveryQueue } from './tables.js';

export type RecoveryStatus = 'PENDING' | 'RECOVERED' | 'NOT_FOUND_DISCARDED' | 'FAILED';
export type RecoveryItem = typeof xmRecoveryQueue.$inferSelect;
type QueueStatus = RecoveryStatus;

export class RecoveryQueueRepo {
  constructor(private readonly db: Database) {}

  /** Enqueues fromNsu..toNsu as PENDING, skipping stored NSUs. Idempotent. Returns inserted count. */
  async enqueueRange(
    tenantId: string,
    companyId: string,
    fromNsu: number,
    toNsu: number,
    now: Date,
  ): Promise<number> {
    const res = await this.db.execute(sql`
      INSERT INTO xm_recovery_queue (tenant_id, company_id, nsu, status, retry_count, next_attempt_at, created_at)
      SELECT ${tenantId}::uuid, ${companyId}::uuid, g, 'PENDING', 0, ${now.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz
      FROM generate_series(${fromNsu}::bigint, ${toNsu}::bigint) AS g
      WHERE NOT EXISTS (
        SELECT 1 FROM xm_documents d WHERE d.company_id = ${companyId}::uuid AND d.nsu = g
      )
      ON CONFLICT (company_id, nsu) DO NOTHING`);
    return res.rowCount ?? 0;
  }

  async discardPendingUpTo(
    tenantId: string,
    companyId: string,
    nsu: number,
    now: Date,
  ): Promise<number> {
    const rows = await this.db
      .update(xmRecoveryQueue)
      .set({
        status: 'NOT_FOUND_DISCARDED',
        lastXMotivo: msg('recovery.discardedByResync'),
        updatedAt: now,
      })
      .where(
        and(
          eq(xmRecoveryQueue.tenantId, tenantId),
          eq(xmRecoveryQueue.companyId, companyId),
          eq(xmRecoveryQueue.status, 'PENDING'),
          lte(xmRecoveryQueue.nsu, nsu),
        ),
      )
      .returning({ id: xmRecoveryQueue.id });
    return rows.length;
  }

  async countByStatus(tenantId: string, companyId: string): Promise<Record<QueueStatus, number>> {
    const rows = await this.db
      .select({ status: xmRecoveryQueue.status, n: sql<number>`count(*)::int` })
      .from(xmRecoveryQueue)
      .where(and(eq(xmRecoveryQueue.tenantId, tenantId), eq(xmRecoveryQueue.companyId, companyId)))
      .groupBy(xmRecoveryQueue.status);
    const out: Record<QueueStatus, number> = {
      PENDING: 0,
      RECOVERED: 0,
      NOT_FOUND_DISCARDED: 0,
      FAILED: 0,
    };
    for (const r of rows) out[r.status] = r.n;
    return out;
  }

  /** Lowest-NSU PENDING item with nsu <= upToNsu (null = no bound), regardless of nextAttemptAt. */
  async nextPending(
    tenantId: string,
    companyId: string,
    upToNsu: number | null,
  ): Promise<RecoveryItem | null> {
    const [row] = await this.db
      .select()
      .from(xmRecoveryQueue)
      .where(
        and(
          eq(xmRecoveryQueue.tenantId, tenantId),
          eq(xmRecoveryQueue.companyId, companyId),
          eq(xmRecoveryQueue.status, 'PENDING'),
          upToNsu === null ? undefined : lte(xmRecoveryQueue.nsu, upToNsu),
        ),
      )
      .orderBy(asc(xmRecoveryQueue.nsu))
      .limit(1);
    return row ?? null;
  }

  async markRecovered(
    tenantId: string,
    itemId: string,
    r: { documentId: string | null; cStat: string; xMotivo: string },
    now: Date,
  ): Promise<void> {
    await this.resolvePending(tenantId, itemId, now, {
      status: 'RECOVERED',
      documentId: r.documentId,
      lastCStat: r.cStat,
      lastXMotivo: r.xMotivo,
    });
  }

  async markNotFound(
    tenantId: string,
    itemId: string,
    r: { cStat: string; xMotivo: string },
    now: Date,
  ): Promise<void> {
    await this.resolvePending(tenantId, itemId, now, {
      status: 'NOT_FOUND_DISCARDED',
      lastCStat: r.cStat,
      lastXMotivo: r.xMotivo,
    });
  }

  async markFailed(
    tenantId: string,
    itemId: string,
    r: { cStat: string; xMotivo: string },
    now: Date,
  ): Promise<void> {
    await this.resolvePending(tenantId, itemId, now, {
      status: 'FAILED',
      lastCStat: r.cStat,
      lastXMotivo: r.xMotivo,
    });
  }

  /** Stays PENDING: retryCount + 1, last result and the next attempt time. */
  async scheduleRetry(
    tenantId: string,
    itemId: string,
    r: { cStat: string | null; xMotivo: string | null; nextAttemptAt: Date },
    now: Date,
  ): Promise<void> {
    await this.resolvePending(tenantId, itemId, now, {
      retryCount: sql`${xmRecoveryQueue.retryCount} + 1`,
      lastCStat: r.cStat,
      lastXMotivo: r.xMotivo,
      nextAttemptAt: r.nextAttemptAt,
    });
  }

  async countPending(tenantId: string, companyId: string, upToNsu: number | null): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(xmRecoveryQueue)
      .where(
        and(
          eq(xmRecoveryQueue.tenantId, tenantId),
          eq(xmRecoveryQueue.companyId, companyId),
          eq(xmRecoveryQueue.status, 'PENDING'),
          upToNsu === null ? undefined : lte(xmRecoveryQueue.nsu, upToNsu),
        ),
      );
    return row?.n ?? 0;
  }

  /** Only a PENDING row of this tenant is ever updated: a resolved item is never re-resolved. */
  private async resolvePending(
    tenantId: string,
    itemId: string,
    now: Date,
    set: Partial<typeof xmRecoveryQueue.$inferInsert> | Record<string, unknown>,
  ): Promise<void> {
    await this.db
      .update(xmRecoveryQueue)
      .set({ ...set, updatedAt: now })
      .where(
        and(
          eq(xmRecoveryQueue.id, itemId),
          eq(xmRecoveryQueue.tenantId, tenantId),
          eq(xmRecoveryQueue.status, 'PENDING'),
        ),
      );
  }

  /** Tenant- and company-scoped page of the queue, ascending by NSU. `page` is 1-based. */
  async listPaged(
    tenantId: string,
    companyId: string,
    q: { status?: RecoveryStatus; page: number; pageSize: number },
  ): Promise<{ items: RecoveryItem[]; page: number; pageSize: number; total: number }> {
    const where = and(
      eq(xmRecoveryQueue.tenantId, tenantId),
      eq(xmRecoveryQueue.companyId, companyId),
      q.status ? eq(xmRecoveryQueue.status, q.status) : undefined,
    );
    const [count] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(xmRecoveryQueue)
      .where(where);
    const items = await this.db
      .select()
      .from(xmRecoveryQueue)
      .where(where)
      .orderBy(asc(xmRecoveryQueue.nsu))
      .limit(q.pageSize)
      .offset((q.page - 1) * q.pageSize);
    return { items, page: q.page, pageSize: q.pageSize, total: count?.n ?? 0 };
  }
}
