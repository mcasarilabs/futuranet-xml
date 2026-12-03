import { beforeAll, describe, expect, it } from 'vitest';
import { DashboardService } from '../../../../src/modules/xml-manager/application/dashboard-service.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { resetDb, testDb } from '../../../support/db.js';
import {
  createCompany,
  createDocument,
  createLoggedRequest,
  createRecoveryItem,
  createTenant,
} from '../../../support/factories.js';

const db = testDb();
const D = (iso: string) => new Date(iso);
const NOV = { fromDay: '2026-11-01', toDay: '2026-11-30' };

describe('DashboardService KPIs', () => {
  let svc: DashboardService;
  let tenantId: string;
  let c1: string;
  beforeAll(async () => {
    await resetDb();
    svc = new DashboardService({ db, clock: new FakeClock() });
    tenantId = (await createTenant(db)).id;
    c1 = (await createCompany(db, tenantId, { cnpj: '12345678000195' })).id;
    const c2 = (await createCompany(db, tenantId, { cnpj: '12345678000276' })).id;
    const tb = (await createTenant(db)).id;
    const cb = (await createCompany(db, tb, { cnpj: '98765432000198' })).id;
    const base = { tenantId, companyId: c1 };
    const p1 = await createDocument(db, base, {
      docType: 'PROC_NFE',
      chNfe: 'K1'.padEnd(44, '1'),
      dhEmi: D('2026-11-20T13:15:00Z'),
      vNf: '1234.56',
      createdAt: D('2026-11-20T14:00:00Z'),
    });
    await createDocument(db, base, {
      docType: 'RES_NFE',
      chNfe: 'K1'.padEnd(44, '1'),
      dhEmi: D('2026-11-20T13:15:00Z'),
      vNf: '1234.56',
      cSitNfe: 1,
      supersededBy: p1,
      createdAt: D('2026-11-20T13:20:00Z'),
    });
    await createDocument(db, base, {
      docType: 'RES_NFE',
      chNfe: 'K2'.padEnd(44, '2'),
      dhEmi: D('2026-11-21T12:00:00Z'),
      vNf: '500.00',
      cSitNfe: 1,
      createdAt: D('2026-11-21T12:05:00Z'),
    });
    await createDocument(db, base, {
      docType: 'RES_NFE',
      chNfe: 'K3'.padEnd(44, '3'),
      dhEmi: D('2026-11-22T12:00:00Z'),
      vNf: '300.00',
      cSitNfe: 3,
      createdAt: D('2026-11-22T12:05:00Z'),
    });
    await createDocument(db, base, {
      docType: 'RES_NFE',
      chNfe: 'K4'.padEnd(44, '4'),
      dhEmi: D('2026-11-22T12:00:00Z'),
      vNf: '200.00',
      cSitNfe: 2,
      createdAt: D('2026-11-22T12:06:00Z'),
    });
    await createDocument(
      db,
      { tenantId, companyId: c2 },
      {
        docType: 'PROC_NFE',
        chNfe: 'K5'.padEnd(44, '5'),
        dhEmi: D('2026-10-28T12:00:00Z'),
        vNf: '999.99',
        createdAt: D('2026-11-23T12:00:00Z'),
      },
    );
    for (let i = 0; i < 4; i++) {
      await createDocument(db, base, {
        docType: 'RES_EVENTO',
        createdAt: D('2026-10-15T12:00:00Z'),
      });
    }
    for (let i = 0; i < 3; i++) {
      await createDocument(
        db,
        { tenantId: tb, companyId: cb },
        { createdAt: D('2026-11-10T12:00:00Z') },
      );
    }
    for (let n = 1; n <= 3; n++) await createRecoveryItem(db, base, { nsu: n });
    await createRecoveryItem(db, base, { nsu: 4, status: 'RECOVERED' });
    await createRecoveryItem(db, { tenantId, companyId: c2 }, { nsu: 1 });
    for (let n = 1; n <= 5; n++)
      await createRecoveryItem(db, { tenantId: tb, companyId: cb }, { nsu: n });
    for (let i = 0; i < 7; i++) {
      await createLoggedRequest(db, base, {
        queryType: 'DIST_NSU',
        startedAt: D(`2026-11-27T10:0${i}:00Z`),
        cStat: '138',
      });
    }
    await createLoggedRequest(db, base, {
      queryType: 'DIST_NSU',
      startedAt: D('2026-11-27T10:10:00Z'),
      cStat: '108',
    });
    await createLoggedRequest(db, base, {
      queryType: 'DIST_NSU',
      startedAt: D('2026-11-27T10:20:00Z'),
      status: 'TRANSPORT_ERROR',
    });
    await createLoggedRequest(db, base, {
      queryType: 'DIST_NSU',
      startedAt: D('2026-11-27T11:59:00Z'),
      status: 'IN_FLIGHT',
    });
    await createLoggedRequest(db, base, {
      queryType: 'DIST_NSU',
      startedAt: D('2026-11-26T10:00:00Z'),
      cStat: '138',
    });
    for (let i = 0; i < 5; i++) {
      await createLoggedRequest(
        db,
        { tenantId: tb, companyId: cb },
        { queryType: 'DIST_NSU', startedAt: D('2026-11-27T11:00:00Z'), cStat: '108' },
      );
    }
  });

  it('computes all KPIs for the tenant', async () => {
    const v = await svc.get(tenantId, NOV);
    expect(v.period).toEqual(NOV);
    expect(v.kpis).toEqual({
      received: { count: 6, previousCount: 4, changePct: 50 },
      totalValue: { amount: '1734.56', nfeCount: 2 },
      recoveryPending: 4,
      sefaz: {
        successRate24h: 0.7778,
        ok24h: 7,
        total24h: 9,
        lastCompletedAt: '2026-11-27T10:10:01.000Z',
      },
    });
  });

  it('scopes by company', async () => {
    const v = await svc.get(tenantId, { ...NOV, companyId: c1 });
    expect(v.kpis.received).toEqual({ count: 5, previousCount: 4, changePct: 25 });
    expect(v.kpis.recoveryPending).toBe(3);
  });

  it('changePct is null without a previous period; other tenant company → 404', async () => {
    const v = await svc.get(tenantId, { fromDay: '2026-09-01', toDay: '2026-09-30' });
    expect(v.kpis.received).toEqual({ count: 0, previousCount: 0, changePct: null });
    const other = (await createTenant(db)).id;
    await expect(svc.get(other, { ...NOV, companyId: c1 })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  // Keep this test and the next one LAST: they add requests to the shared fixture.
  it('sefazHealth follows the 15-minute rule (design §9.1)', async () => {
    const ctx = { tenantId, companyId: c1 };
    expect((await svc.get(tenantId, NOV)).sefazHealth).toBeNull();
    await createLoggedRequest(db, ctx, {
      queryType: 'DIST_NSU',
      startedAt: D('2026-11-27T11:50:00Z'),
      cStat: '138',
    });
    expect((await svc.get(tenantId, NOV)).sefazHealth).toBe('OPERATIONAL');
    await createLoggedRequest(db, ctx, {
      queryType: 'DIST_NSU',
      startedAt: D('2026-11-27T11:52:00Z'),
      cStat: '108',
    });
    expect((await svc.get(tenantId, NOV)).sefazHealth).toBe('UNSTABLE');
  });

  it('sefazHealth is UNAVAILABLE when every request in the last 15 minutes failed', async () => {
    const t3 = (await createTenant(db)).id;
    const c3 = await createCompany(db, t3, { cnpj: '11222333000181' });
    await createLoggedRequest(
      db,
      { tenantId: t3, companyId: c3.id },
      { queryType: 'DIST_NSU', startedAt: D('2026-11-27T11:55:00Z'), status: 'TRANSPORT_ERROR' },
    );
    await createLoggedRequest(
      db,
      { tenantId: t3, companyId: c3.id },
      { queryType: 'DIST_NSU', startedAt: D('2026-11-27T11:56:00Z'), cStat: '109' },
    );
    expect((await svc.get(t3, NOV)).sefazHealth).toBe('UNAVAILABLE');
  });
});
