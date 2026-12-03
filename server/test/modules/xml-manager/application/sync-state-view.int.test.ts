import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { SyncStateViewService } from '../../../../src/modules/xml-manager/application/sync-state-view-service.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { closeTestDb, resetDb, testConfig, testDb } from '../../../support/db.js';
import {
  createCompany,
  createLoggedRequest,
  createRecoveryItem,
  createSyncState,
  createTenant,
} from '../../../support/factories.js';

const db = testDb();
afterAll(async () => {
  await closeTestDb();
});
const at = (iso: string) => new Date(iso);

describe('SyncStateViewService.getView', () => {
  let svc: SyncStateViewService;
  let tenantId: string;
  let company: { id: string; tenantId: string };
  let companyId: string;
  beforeEach(async () => {
    await resetDb();
    svc = new SyncStateViewService({ db, clock: new FakeClock(), config: testConfig() }); // pointQuotaPerHour = 18
    tenantId = (await createTenant(db)).id;
    company = await createCompany(db, tenantId);
    companyId = company.id;
  });

  it('computes quota, countdown timestamps and recovery progress', async () => {
    await createSyncState(db, company, {
      status: 'LOCKED_656',
      localUltNsu: 100,
      recoveryTargetNsu: 110,
      lockedUntil: at('2026-11-27T12:40:00Z'),
      lastCstat: '656',
      lastXmotivo: 'Rejeicao: Consumo Indevido',
    });
    const statuses = ['RECOVERED', 'NOT_FOUND_DISCARDED', 'FAILED', 'RECOVERED'] as const;
    const ctx = { tenantId, companyId };
    for (let nsu = 101; nsu <= 110; nsu++) {
      await createRecoveryItem(db, ctx, { nsu, status: statuses[nsu - 101] ?? 'PENDING' });
    }
    await createRecoveryItem(db, ctx, { nsu: 90, status: 'RECOVERED' }); // old gap, outside range
    for (let i = 0; i < 4; i++) {
      await createLoggedRequest(db, ctx, {
        queryType: 'CONS_NSU',
        startedAt: at(`2026-11-27T11:1${i}:00Z`),
      });
    }
    await createLoggedRequest(db, ctx, {
      queryType: 'CONS_NSU',
      startedAt: at('2026-11-27T11:20:00Z'),
      status: 'TRANSPORT_ERROR',
    });
    await createLoggedRequest(db, ctx, {
      queryType: 'CONS_CH_NFE',
      startedAt: at('2026-11-27T11:30:00Z'),
    });
    await createLoggedRequest(db, ctx, {
      queryType: 'CONS_NSU',
      startedAt: at('2026-11-27T10:50:00Z'),
    }); // outside 60 min
    await createLoggedRequest(db, ctx, {
      queryType: 'DIST_NSU',
      startedAt: at('2026-11-27T11:55:00Z'),
      cStat: '656',
    });

    expect(await svc.getView(tenantId, companyId)).toEqual({
      companyId,
      status: 'LOCKED_656',
      pauseReason: null,
      resumeStatus: null,
      localUltNsu: 100,
      maxNsu: null,
      distNotBefore: null,
      lockedUntil: '2026-11-27T12:40:00.000Z',
      backoffUntil: null,
      lastCStat: '656',
      lastXMotivo: 'Rejeicao: Consumo Indevido',
      lastSuccessAt: null,
      quota: { used: 6, limit: 18, retryAt: null },
      recovery: { done: 4, total: 10, targetNsu: 110 },
      initialNsuEditable: false,
    });
  });

  it('a fresh company has an empty quota, no recovery and an editable initial NSU', async () => {
    await createSyncState(db, company);
    expect(await svc.getView(tenantId, companyId)).toMatchObject({
      status: 'ACTIVE',
      quota: { used: 0, limit: 18, retryAt: null },
      recovery: { done: 0, total: 0, targetNsu: null },
      initialNsuEditable: true,
    });
  });

  it('quota.retryAt is the oldest counted request + 60 min once the limit is reached, otherwise null', async () => {
    await createSyncState(db, company);
    const ctx = { tenantId, companyId };
    const limited = new SyncStateViewService({
      db,
      clock: new FakeClock(),
      config: testConfig({ pointQuotaPerHour: 2 }),
    });
    await createLoggedRequest(db, ctx, {
      queryType: 'CONS_NSU',
      startedAt: at('2026-11-27T11:20:00Z'),
    });
    expect((await limited.getView(tenantId, companyId)).quota).toEqual({
      used: 1,
      limit: 2,
      retryAt: null,
    });
    await createLoggedRequest(db, ctx, {
      queryType: 'CONS_CH_NFE',
      startedAt: at('2026-11-27T11:40:00Z'),
    });
    expect((await limited.getView(tenantId, companyId)).quota).toEqual({
      used: 2,
      limit: 2,
      retryAt: '2026-11-27T12:20:00.000Z',
    });
  });

  it('another tenant gets 404', async () => {
    await createSyncState(db, company);
    const other = (await createTenant(db)).id;
    await expect(svc.getView(other, companyId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Empresa não encontrada.',
    });
  });
});
