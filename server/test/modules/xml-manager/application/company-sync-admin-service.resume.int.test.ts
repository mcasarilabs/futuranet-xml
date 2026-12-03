import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createTenant } from '../../../support/factories.js';
import { createXmHarness, seedRecovering, type XmHarness } from '../../../support/xm-harness.js';
import { CompanySyncAdminService } from '../../../../src/modules/xml-manager/application/company-sync-admin-service.js';
import { xmSyncState } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

describe('CompanySyncAdminService.resume', () => {
  let h: XmHarness;
  let svc: CompanySyncAdminService;
  beforeEach(() => {
    h = createXmHarness();
    svc = new CompanySyncAdminService({ db, clock: h.clock, config: h.config });
  });

  it('PAUSED_AUTH without pending items resumes ACTIVE with no NSU change', async () => {
    const { tenantId, companyId } = await seedRecovering(h, {
      localUltNsu: 42,
      target: null,
      pending: [],
      status: 'PAUSED_AUTH',
      pauseReason: 'CERT_ERROR_593',
    });
    expect(await svc.resume(tenantId, companyId)).toMatchObject({
      status: 'ACTIVE',
      localUltNsu: 42,
      pauseReason: null,
    });
  });

  it('PAUSED_AUDIT with PENDING items resumes RECOVERING_GAPS', async () => {
    const { tenantId, companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: 7,
      pending: [6, 7],
      status: 'PAUSED_AUDIT',
      pauseReason: 'REQUEST_INVALID_404',
    });
    expect(await svc.resume(tenantId, companyId)).toMatchObject({
      status: 'RECOVERING_GAPS',
      localUltNsu: 5,
      recoveryTargetNsu: 7,
    });
  });

  it('PENDING items without a target also resume RECOVERING_GAPS', async () => {
    const { tenantId, companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: null,
      pending: [6],
      status: 'PAUSED_AUTH',
      pauseReason: 'CERT_ERROR_593',
    });
    expect(await svc.resume(tenantId, companyId)).toMatchObject({ status: 'RECOVERING_GAPS' });
    const [row] = await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId));
    expect(row!.status).toBe('RECOVERING_GAPS');
  });

  it('stays LOCKED_656 while a SEFAZ lock is still running', async () => {
    const { tenantId, companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: 7,
      pending: [6, 7],
      status: 'PAUSED_AUDIT',
      pauseReason: 'AUDIT_589',
      lockedUntil: new Date('2026-11-27T12:30:00.000Z'),
    });
    expect(await svc.resume(tenantId, companyId)).toMatchObject({
      status: 'LOCKED_656',
      lockedUntil: new Date('2026-11-27T12:30:00.000Z'),
    });
  });

  it('refuses to resume a GAP_TOO_LARGE pause (409)', async () => {
    const { tenantId, companyId } = await seedRecovering(h, {
      localUltNsu: 0,
      target: 6000,
      pending: [],
      status: 'PAUSED_AUDIT',
      pauseReason: 'GAP_TOO_LARGE',
    });
    await expect(svc.resume(tenantId, companyId)).rejects.toMatchObject({
      code: 'CONFLICT',
      status: 409,
      message: 'A lacuna de NSUs é grande demais: use "Aceitar lacuna" ou "Ressincronizar".',
    });
  });

  it('refuses to resume an ACTIVE company (409)', async () => {
    const { tenantId, companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: null,
      pending: [],
      status: 'ACTIVE',
    });
    await expect(svc.resume(tenantId, companyId)).rejects.toMatchObject({
      code: 'CONFLICT',
      status: 409,
      message: 'Esta ação não está disponível no status atual da sincronização.',
    });
  });

  it('returns 404 for a company of another tenant and changes nothing', async () => {
    const { companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: null,
      pending: [],
      status: 'PAUSED_AUTH',
      pauseReason: 'CERT_ERROR_593',
    });
    const other = await createTenant(db);
    await expect(svc.resume(other.id, companyId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
    const [s] = await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId));
    expect(s!.status).toBe('PAUSED_AUTH');
  });
});
