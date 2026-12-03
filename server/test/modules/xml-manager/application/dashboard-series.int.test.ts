import { beforeAll, describe, expect, it } from 'vitest';
import { DashboardService } from '../../../../src/modules/xml-manager/application/dashboard-service.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { resetDb, testDb } from '../../../support/db.js';
import {
  createCompany,
  createDocument,
  createLoggedRequest,
  createRecoveryItem,
  createSyncState,
  createTenant,
} from '../../../support/factories.js';

const db = testDb();
const D = (iso: string) => new Date(iso);
const NOV = { fromDay: '2026-11-01', toDay: '2026-11-30' };

describe('DashboardService series and rows', () => {
  let svc: DashboardService;
  let tenantId: string;
  let c1: string;
  let c2: string;
  beforeAll(async () => {
    await resetDb();
    svc = new DashboardService({ db, clock: new FakeClock() });
    tenantId = (await createTenant(db)).id;
    const co1 = await createCompany(db, tenantId, {
      cnpj: '12345678000276',
      legalName: 'ACME FILIAL',
    });
    const co2 = await createCompany(db, tenantId, {
      cnpj: '12345678000195',
      legalName: 'ACME MATRIZ',
    });
    c1 = co1.id;
    c2 = co2.id;
    await createSyncState(db, co1, {
      status: 'RECOVERING_GAPS',
      localUltNsu: 100,
      recoveryTargetNsu: 105,
    });
    await createSyncState(db, co2, {
      status: 'ACTIVE',
      lastSuccessAt: D('2026-11-27T11:42:00Z'),
    });
    for (let nsu = 101; nsu <= 105; nsu++) {
      await createRecoveryItem(
        db,
        { tenantId, companyId: c1 },
        { nsu, status: nsu <= 102 ? 'RECOVERED' : 'PENDING' },
      );
    }
    await createDocument(
      db,
      { tenantId, companyId: c2 },
      { docType: 'PROC_NFE', createdAt: D('2026-11-20T02:30:00Z') },
    ); // 19/11 in São Paulo
    await createDocument(
      db,
      { tenantId, companyId: c2 },
      { docType: 'RES_NFE', createdAt: D('2026-11-20T13:00:00Z') },
    );
    await createDocument(
      db,
      { tenantId, companyId: c2 },
      { docType: 'PROC_EVENTO', createdAt: D('2026-11-20T14:00:00Z') },
    );
    for (let i = 0; i < 10; i++) {
      await createDocument(
        db,
        { tenantId, companyId: c1 },
        { docType: 'RES_NFE', createdAt: D(`2026-11-25T10:${String(i).padStart(2, '0')}:00Z`) },
      );
    }
    await createLoggedRequest(
      db,
      { tenantId, companyId: c2 },
      { queryType: 'DIST_NSU', startedAt: D('2026-11-27T11:00:00Z'), cStat: '137' },
    );
    await createLoggedRequest(
      db,
      { tenantId, companyId: c1 },
      { queryType: 'CONS_NSU', startedAt: D('2026-11-27T11:10:00Z'), cStat: '138' },
    );
    await createLoggedRequest(
      db,
      { tenantId, companyId: c2 },
      { queryType: 'EVENT_CIENCIA', startedAt: D('2026-11-27T11:20:00Z'), cStat: '128' },
    );
    await createLoggedRequest(
      db,
      { tenantId, companyId: c1 },
      { queryType: 'CONS_NSU', startedAt: D('2026-11-27T11:30:00Z'), status: 'TRANSPORT_ERROR' },
    );
    await createLoggedRequest(
      db,
      { tenantId, companyId: c1 },
      { queryType: 'DIST_NSU', startedAt: D('2026-11-27T11:59:00Z'), status: 'IN_FLIGHT' },
    );
  });

  it('daily series covers every day and buckets by São Paulo date', async () => {
    const v = await svc.get(tenantId, NOV);
    expect(v.daily).toHaveLength(30);
    expect(v.daily[0]).toEqual({ day: '2026-11-01', procNfe: 0, others: 0 });
    expect(v.daily.find((d) => d.day === '2026-11-19')).toEqual({
      day: '2026-11-19',
      procNfe: 1,
      others: 0,
    });
    expect(v.daily.find((d) => d.day === '2026-11-20')).toEqual({
      day: '2026-11-20',
      procNfe: 0,
      others: 2,
    });
    expect(v.daily.find((d) => d.day === '2026-11-25')).toEqual({
      day: '2026-11-25',
      procNfe: 0,
      others: 10,
    });
  });

  it('per-CNPJ rows: head office first, with recovery progress', async () => {
    const v = await svc.get(tenantId, NOV);
    expect(v.companies.map((r) => [r.cnpj, r.status, r.recovery])).toEqual([
      ['12345678000195', 'ACTIVE', { done: 0, total: 0 }],
      ['12345678000276', 'RECOVERING_GAPS', { done: 2, total: 5 }],
    ]);
    expect(v.companies[0]).toMatchObject({
      legalName: 'ACME MATRIZ',
      isHeadOffice: true,
      lastSuccessAt: '2026-11-27T11:42:00.000Z',
    });
    expect((await svc.get(tenantId, { ...NOV, companyId: c1 })).companies).toHaveLength(1);
  });

  it('latest 3 finished requests and latest 10 documents', async () => {
    const v = await svc.get(tenantId, NOV);
    expect(v.latestEvents.map((e) => [e.queryType, e.origin, e.cStat, e.at])).toEqual([
      ['CONS_NSU', 'RECOVERY', null, '2026-11-27T11:30:01.000Z'],
      ['EVENT_CIENCIA', 'CIENCIA', '128', '2026-11-27T11:20:01.000Z'],
      ['CONS_NSU', 'RECOVERY', '138', '2026-11-27T11:10:01.000Z'],
    ]);
    expect(v.latestDocuments).toHaveLength(10);
    expect(v.latestDocuments[0]!.createdAt).toBe('2026-11-25T10:09:00.000Z');
  });
});
