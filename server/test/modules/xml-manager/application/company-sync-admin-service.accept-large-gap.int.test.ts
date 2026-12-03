import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createDocument, createTenant } from '../../../support/factories.js';
import { createXmHarness, seedRecovering, type XmHarness } from '../../../support/xm-harness.js';
import { CompanySyncAdminService } from '../../../../src/modules/xml-manager/application/company-sync-admin-service.js';
import { xmRecoveryQueue } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

describe('CompanySyncAdminService.acceptLargeGap', () => {
  let h: XmHarness;
  let svc: CompanySyncAdminService;
  beforeEach(() => {
    h = createXmHarness();
    svc = new CompanySyncAdminService({ db, clock: h.clock, config: h.config });
  });

  const gapTooLarge = (lockedUntil: Date | null) =>
    seedRecovering(h, {
      localUltNsu: 0,
      target: 6000,
      pending: [],
      status: 'PAUSED_AUDIT',
      pauseReason: 'GAP_TOO_LARGE',
      lockedUntil,
    });
  const pendingCount = async (companyId: string) =>
    (
      await db
        .select()
        .from(xmRecoveryQueue)
        .where(and(eq(xmRecoveryQueue.companyId, companyId), eq(xmRecoveryQueue.status, 'PENDING')))
    ).length;

  it('enqueues the stored range (skipping stored NSUs) and stays LOCKED_656 while the lock is active', async () => {
    const c = await gapTooLarge(new Date('2026-11-27T12:30:00.000Z'));
    await createDocument(db, c, { nsu: 3 });

    const s = await svc.acceptLargeGap(c.tenantId, c.companyId);

    expect(s).toMatchObject({
      status: 'LOCKED_656',
      pauseReason: null,
      recoveryTargetNsu: 6000,
      localUltNsu: 0,
    });
    expect(await pendingCount(c.companyId)).toBe(5999);
  });

  it('goes straight to RECOVERING_GAPS when the lock already expired', async () => {
    const c = await gapTooLarge(new Date('2026-11-27T11:00:00.000Z'));
    expect(await svc.acceptLargeGap(c.tenantId, c.companyId)).toMatchObject({
      status: 'RECOVERING_GAPS',
      recoveryTargetNsu: 6000,
    });
    expect(await pendingCount(c.companyId)).toBe(6000);
  });

  it('is refused for other pause reasons (409)', async () => {
    const { tenantId, companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: null,
      pending: [],
      status: 'PAUSED_AUDIT',
      pauseReason: 'AUDIT_589',
    });
    await expect(svc.acceptLargeGap(tenantId, companyId)).rejects.toMatchObject({
      code: 'CONFLICT',
      status: 409,
    });
  });

  it('returns 404 for a company of another tenant and enqueues nothing', async () => {
    const { companyId } = await gapTooLarge(null);
    const other = await createTenant(db);
    await expect(svc.acceptLargeGap(other.id, companyId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
    expect(await pendingCount(companyId)).toBe(0);
  });
});
