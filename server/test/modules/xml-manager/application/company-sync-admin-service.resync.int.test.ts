import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createTenant } from '../../../support/factories.js';
import { createXmHarness, seedRecovering, type XmHarness } from '../../../support/xm-harness.js';
import { CompanySyncAdminService } from '../../../../src/modules/xml-manager/application/company-sync-admin-service.js';
import { xmRecoveryQueue } from '../../../../src/modules/xml-manager/infra/tables.js';
import { notifications } from '../../../../src/shared/db/tables/notifications.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

describe('CompanySyncAdminService.resync', () => {
  let h: XmHarness;
  let svc: CompanySyncAdminService;
  beforeEach(() => {
    h = createXmHarness();
    svc = new CompanySyncAdminService({ db, clock: h.clock, config: h.config });
  });

  const pausedAudit = () =>
    seedRecovering(h, {
      localUltNsu: 100,
      target: 103,
      pending: [101, 102, 103],
      status: 'PAUSED_AUDIT',
      pauseReason: 'AUDIT_589',
    });

  it('sets localUltNsu, discards PENDING up to it, clears the target and notifies', async () => {
    const { tenantId, companyId } = await pausedAudit();

    const s = await svc.resync(tenantId, companyId, 102);

    expect(s).toMatchObject({
      status: 'ACTIVE',
      localUltNsu: 102,
      recoveryTargetNsu: null,
      pauseReason: null,
    });
    const items = await db
      .select()
      .from(xmRecoveryQueue)
      .where(eq(xmRecoveryQueue.companyId, companyId))
      .orderBy(asc(xmRecoveryQueue.nsu));
    expect(items.map((i) => [i.nsu, i.status, i.lastXMotivo])).toEqual([
      [101, 'NOT_FOUND_DISCARDED', 'Descartado por ressincronização manual'],
      [102, 'NOT_FOUND_DISCARDED', 'Descartado por ressincronização manual'],
      [103, 'PENDING', null],
    ]);
    const n = (
      await db.select().from(notifications).where(eq(notifications.tenantId, tenantId))
    ).filter((x) => x.kind === 'SYNC_MANUAL_RESYNC');
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({
      companyId,
      messagePt:
        'Ressincronização manual: NSU local definido como 000000000000102; 2 NSU(s) pendente(s) descartado(s).',
    });
  });

  it('is only allowed from PAUSED_AUDIT (409)', async () => {
    const { tenantId, companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: null,
      pending: [],
      status: 'ACTIVE',
    });
    await expect(svc.resync(tenantId, companyId, 10)).rejects.toMatchObject({
      code: 'CONFLICT',
      status: 409,
    });
  });

  it.each([-1, 1.5, 1_000_000_000_000_000])('rejects invalid ultNsu %s (400)', async (ultNsu) => {
    const { tenantId, companyId } = await pausedAudit();
    await expect(svc.resync(tenantId, companyId, ultNsu)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      status: 400,
      message: 'NSU inválido: informe um número inteiro entre 0 e 999999999999999.',
    });
  });

  it('returns 404 for a company of another tenant and changes nothing', async () => {
    const { companyId } = await pausedAudit();
    const other = await createTenant(db);
    await expect(svc.resync(other.id, companyId, 102)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
    expect(
      (await db.select().from(xmRecoveryQueue).where(eq(xmRecoveryQueue.status, 'PENDING'))).length,
    ).toBe(3);
  });
});
