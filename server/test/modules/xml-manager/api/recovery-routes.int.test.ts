import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, signIn, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import { createCompany, createRecoveryItem, createSyncState } from '../../../support/factories.js';

describe('GET recovery-queue', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  it('pages items ascending by NSU and filters by status', async () => {
    const m = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, m.tenantId!);
    await createSyncState(t.db, c, { status: 'RECOVERING_GAPS' });
    for (let nsu = 201; nsu <= 230; nsu++) {
      await createRecoveryItem(
        t.db,
        { tenantId: m.tenantId!, companyId: c.id },
        { nsu, status: nsu <= 203 ? 'RECOVERED' : 'PENDING' },
      );
    }
    const url = `/api/xml-manager/companies/${c.id}/recovery-queue`;
    const p2 = await t.app.inject({
      method: 'GET',
      url: `${url}?page=2&pageSize=25`,
      headers: { cookie: m.cookie },
    });
    expect(p2.json()).toMatchObject({
      page: 2,
      pageSize: 25,
      total: 30,
      summary: { pending: 27, recovered: 3, notFoundDiscarded: 0, failed: 0, targetNsu: null },
    });
    expect(p2.json().items.map((i: { nsu: number }) => i.nsu)).toEqual([226, 227, 228, 229, 230]);
    const pending = await t.app.inject({
      method: 'GET',
      url: `${url}?status=PENDING`,
      headers: { cookie: m.cookie },
    });
    expect(pending.json().total).toBe(27);
    expect(pending.json().items[0]).toMatchObject({
      nsu: 204,
      status: 'PENDING',
      retryCount: 0,
      documentId: null,
    });
    expect(
      (
        await t.app.inject({
          method: 'GET',
          url: `${url}?status=OUTRO`,
          headers: { cookie: m.cookie },
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await t.app.inject({
          method: 'GET',
          url: `${url}?pageSize=101`,
          headers: { cookie: m.cookie },
        })
      ).statusCode,
    ).toBe(400);
  });

  it('another tenant → 404', async () => {
    const a = await signIn(t, { role: 'member' });
    const b = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, a.tenantId!);
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/xml-manager/companies/${c.id}/recovery-queue`,
      headers: { cookie: b.cookie },
    });
    expect(res.statusCode).toBe(404);
  });
});
