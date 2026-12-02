import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import {
  createSefazRequest,
  createSyncedCompany,
  createTenant,
} from '../../../support/factories.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { SefazRequestRepo } from '../../../../src/modules/xml-manager/infra/sefaz-request-repo.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

describe('SefazRequestRepo', () => {
  it('inserts an IN_FLIGHT row and finishes it', async () => {
    const c = await createSyncedCompany(db);
    const repo = new SefazRequestRepo(db);
    const id = await repo.insertInFlight(c.tenantId, {
      companyId: c.companyId,
      service: 'DIST_DFE',
      queryType: 'DIST_NSU',
      origin: 'SCHEDULER',
      requestNsu: 42,
      chNfe: null,
      startedAt: NOW,
    });
    expect(await repo.getById(c.tenantId, id)).toMatchObject({
      status: 'IN_FLIGHT',
      requestNsu: 42,
      startedAt: NOW,
      finishedAt: null,
    });
    await repo.setLatency(id, 120);
    await repo.finish(id, {
      status: 'COMPLETED',
      finishedAt: plusMin(1),
      cStat: '138',
      xMotivo: 'Documento localizado',
      ultNsu: 50,
      maxNsu: 80,
      docCount: 8,
    });
    expect(await repo.getById(c.tenantId, id)).toMatchObject({
      status: 'COMPLETED',
      cStat: '138',
      ultNsu: 50,
      maxNsu: 80,
      docCount: 8,
      latencyMs: 120,
      finishedAt: plusMin(1),
    });
  });

  it('counts only point queries of this company inside the window, any status', async () => {
    const c = await createSyncedCompany(db);
    const other = await createSyncedCompany(db, { company: { cnpj: '11222333000181' } });
    await createSefazRequest(db, c, { queryType: 'CONS_NSU', startedAt: plusMin(-59) });
    await createSefazRequest(db, c, {
      queryType: 'CONS_CH_NFE',
      startedAt: plusMin(-10),
      status: 'TRANSPORT_ERROR',
    });
    await createSefazRequest(db, c, {
      queryType: 'CONS_NSU',
      startedAt: plusMin(-5),
      status: 'IN_FLIGHT',
    });
    await createSefazRequest(db, c, { queryType: 'CONS_NSU', startedAt: plusMin(-60) });
    await createSefazRequest(db, c, { queryType: 'DIST_NSU', startedAt: plusMin(-1) });
    await createSefazRequest(db, c, {
      queryType: 'EVENT_CIENCIA',
      service: 'RECEPCAO_EVENTO',
      startedAt: plusMin(-1),
    });
    await createSefazRequest(db, other, { queryType: 'CONS_NSU', startedAt: plusMin(-1) });
    expect(
      await new SefazRequestRepo(db).listPointQueryStarts(c.tenantId, c.companyId, plusMin(-60)),
    ).toEqual([plusMin(-59), plusMin(-10), plusMin(-5)]);
  });

  it('hides rows of another tenant', async () => {
    const c = await createSyncedCompany(db);
    const id = await createSefazRequest(db, c);
    expect(await new SefazRequestRepo(db).getById((await createTenant(db)).id, id)).toBeNull();
  });
});
