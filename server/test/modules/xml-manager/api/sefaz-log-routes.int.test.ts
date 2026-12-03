import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, signIn, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import { createCompany, createLoggedRequest } from '../../../support/factories.js';

describe('GET /api/xml-manager/sefaz-requests', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  it('lists the tenant requests newest first with filters', async () => {
    const a = await signIn(t, { role: 'member' });
    const b = await signIn(t, { role: 'member' });
    const c1 = await createCompany(t.db, a.tenantId!, { cnpj: '12345678000195' });
    const c2 = await createCompany(t.db, a.tenantId!, { cnpj: '12345678000276' });
    const cb = await createCompany(t.db, b.tenantId!, { cnpj: '98765432000198' });
    await createLoggedRequest(
      t.db,
      { tenantId: a.tenantId!, companyId: c1.id },
      { queryType: 'DIST_NSU', startedAt: new Date('2026-11-27T11:00:00Z'), cStat: '138' },
    );
    await createLoggedRequest(
      t.db,
      { tenantId: a.tenantId!, companyId: c1.id },
      { queryType: 'DIST_NSU', startedAt: new Date('2026-11-27T11:50:00Z'), cStat: '137' },
    );
    await createLoggedRequest(
      t.db,
      { tenantId: a.tenantId!, companyId: c2.id },
      { queryType: 'CONS_NSU', startedAt: new Date('2026-10-10T12:00:00Z'), cStat: '656' },
    );
    await createLoggedRequest(
      t.db,
      { tenantId: b.tenantId!, companyId: cb.id },
      { queryType: 'DIST_NSU', startedAt: new Date('2026-11-27T11:55:00Z') },
    );
    const get = (q: string, cookie = a.cookie) =>
      t.app.inject({
        method: 'GET',
        url: `/api/xml-manager/sefaz-requests${q}`,
        headers: { cookie },
      });

    const all = (await get('')).json();
    expect(all.total).toBe(3);
    expect(all.items[0]).toMatchObject({
      companyId: c1.id,
      cnpj: '12345678000195',
      queryType: 'DIST_NSU',
      origin: 'SCHEDULER',
      cStat: '137',
      startedAt: '2026-11-27T11:50:00.000Z',
    });
    expect((await get('?queryType=CONS_NSU')).json().total).toBe(1);
    expect((await get('?cStat=656')).json().items[0].companyId).toBe(c2.id);
    expect((await get(`?companyId=${c1.id}`)).json().total).toBe(2);
    expect((await get('?from=2026-11-01&to=2026-11-30')).json().total).toBe(2);
    expect((await get('?from=2026-11-30&to=2026-11-01')).json().error.message).toBe(
      'O período informado é inválido.',
    );
    expect((await get(`?companyId=${c1.id}`, b.cookie)).statusCode).toBe(404);
    expect((await get('', b.cookie)).json().total).toBe(1);
  });
});
