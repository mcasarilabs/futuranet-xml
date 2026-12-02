import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { Database } from '../../../shared/db/client.js';
import { xmManifestations, xmSyncState } from './tables.js';

export type ManifestationRow = typeof xmManifestations.$inferSelect;
export const CIENCIA_CLAIM_MS = 5 * 60_000;

export class ManifestationRepo {
  constructor(private readonly db: Database) {}

  /** PENDING 210210/1 due now. False when it already exists. */
  async enqueue(
    tenantId: string,
    p: { companyId: string; chNfe: string; documentId: string | null; now: Date },
  ): Promise<boolean> {
    const rows = await this.db
      .insert(xmManifestations)
      .values({
        tenantId,
        companyId: p.companyId,
        chNfe: p.chNfe,
        documentId: p.documentId,
        status: 'PENDING',
        tpEvento: '210210',
        nSeqEvento: 1,
        attempts: 0,
        nextAttemptAt: p.now,
      })
      .onConflictDoNothing()
      .returning({ id: xmManifestations.id });
    return rows.length > 0;
  }

  /** Claims due PENDING rows (oldest first, SKIP LOCKED) and hides them for CIENCIA_CLAIM_MS. */
  async claimDue(
    tenantId: string,
    companyId: string,
    now: Date,
    limit = 20,
  ): Promise<ManifestationRow[]> {
    return this.db
      .update(xmManifestations)
      .set({ nextAttemptAt: new Date(now.getTime() + CIENCIA_CLAIM_MS), updatedAt: now })
      .where(
        inArray(
          xmManifestations.id,
          this.db
            .select({ id: xmManifestations.id })
            .from(xmManifestations)
            .where(
              and(
                eq(xmManifestations.tenantId, tenantId),
                eq(xmManifestations.companyId, companyId),
                eq(xmManifestations.status, 'PENDING'),
                lte(xmManifestations.nextAttemptAt, now),
              ),
            )
            .orderBy(asc(xmManifestations.createdAt), asc(xmManifestations.id))
            .limit(limit)
            .for('update', { skipLocked: true }),
        ),
      )
      .returning();
  }

  async update(
    tenantId: string,
    id: string,
    patch: Partial<
      Pick<
        ManifestationRow,
        'status' | 'cStat' | 'xMotivo' | 'protocol' | 'attempts' | 'nextAttemptAt'
      >
    >,
    now: Date,
  ): Promise<void> {
    await this.db
      .update(xmManifestations)
      .set({ ...patch, updatedAt: now })
      .where(and(eq(xmManifestations.id, id), eq(xmManifestations.tenantId, tenantId)));
  }

  /** Cross-tenant (scheduler). Excludes locked, backing-off, paused or disabled companies. */
  async listCompaniesWithDue(now: Date): Promise<Array<{ tenantId: string; companyId: string }>> {
    return this.db
      .selectDistinct({
        tenantId: xmManifestations.tenantId,
        companyId: xmManifestations.companyId,
      })
      .from(xmManifestations)
      .innerJoin(xmSyncState, eq(xmSyncState.companyId, xmManifestations.companyId))
      .where(
        and(
          eq(xmManifestations.status, 'PENDING'),
          lte(xmManifestations.nextAttemptAt, now),
          sql`(${xmSyncState.lockedUntil} IS NULL OR ${xmSyncState.lockedUntil} <= ${now.toISOString()}::timestamptz)`,
          sql`(${xmSyncState.backoffUntil} IS NULL OR ${xmSyncState.backoffUntil} <= ${now.toISOString()}::timestamptz)`,
          sql`${xmSyncState.status} NOT IN ('PAUSED_AUTH','PAUSED_AUDIT','DISABLED')`,
        ),
      );
  }
}
