import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, signIn, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import { createCompany, createDocument } from '../../../support/factories.js';

const KEY1 = '35261198765432000198550010004829101123456780';

describe('documents routes', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  it('lists with query filters and pagination', async () => {
    const m = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, m.tenantId!);
    const ctx = { tenantId: m.tenantId!, companyId: c.id };
    await createDocument(t.db, ctx, {
      docType: 'PROC_NFE',
      chNfe: KEY1,
      dhEmi: new Date('2026-11-20T13:15:00Z'),
    });
    await createDocument(t.db, ctx, {
      docType: 'RES_NFE',
      cSitNfe: 3,
      dhEmi: new Date('2026-10-05T12:00:00Z'),
    });
    const get = (q: string) =>
      t.app.inject({
        method: 'GET',
        url: `/api/xml-manager/documents${q}`,
        headers: { cookie: m.cookie },
      });
    expect((await get('')).json()).toMatchObject({ page: 1, pageSize: 25, total: 2 });
    expect((await get('?docType=PROC_NFE,RES_EVENTO')).json().total).toBe(1);
    expect((await get('?cSitNFe=3')).json().total).toBe(1);
    expect((await get('?from=2026-11-01&to=2026-11-30')).json().items[0].chNFe).toBe(KEY1);
    expect((await get(`?companyId=${c.id}&pageSize=1&page=2`)).json().items).toHaveLength(1);
    expect((await get('?docType=CTE')).statusCode).toBe(400);
    expect((await get('?from=2026-11-31&to=2026-12-01')).statusCode).toBe(400);
  });

  it('detail for own document; 404 for other tenant and unknown id', async () => {
    const a = await signIn(t, { role: 'member' });
    const b = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, a.tenantId!);
    const docId = await createDocument(
      t.db,
      { tenantId: a.tenantId!, companyId: c.id },
      { chNfe: KEY1 },
    );
    const own = await t.app.inject({
      method: 'GET',
      url: `/api/xml-manager/documents/${docId}`,
      headers: { cookie: a.cookie },
    });
    expect(own.json()).toMatchObject({ id: docId, chNFe: KEY1, related: [] });
    const foreign = await t.app.inject({
      method: 'GET',
      url: `/api/xml-manager/documents/${docId}`,
      headers: { cookie: b.cookie },
    });
    expect(foreign.statusCode).toBe(404);
    expect(foreign.json()).toEqual({
      error: { code: 'NOT_FOUND', message: 'Documento não encontrado.' },
    });
    expect(
      (
        await t.app.inject({
          method: 'GET',
          url: `/api/xml-manager/documents?companyId=${c.id}`,
          headers: { cookie: b.cookie },
        })
      ).statusCode,
    ).toBe(404);
  });
});
