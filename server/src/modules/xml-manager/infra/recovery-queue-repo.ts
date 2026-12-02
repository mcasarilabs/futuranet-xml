import { and, eq, lte, sql } from 'drizzle-orm';
import type { Database } from '../../../shared/db/client.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import { xmRecoveryQueue } from './tables.js';

type QueueStatus = 'PENDING' | 'RECOVERED' | 'NOT_FOUND_DISCARDED' | 'FAILED';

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
}
