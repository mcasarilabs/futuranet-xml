import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, signIn, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import { createCompany, createSyncState } from '../../../support/factories.js';

describe('GET /api/xml-manager/companies/:id/sync-state', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  it('returns the view for a member of the owning tenant', async () => {
    const m = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, m.tenantId!);
    await createSyncState(t.db, c, {
      status: 'WAITING_WINDOW',
      localUltNsu: 345,
      distNotBefore: new Date('2026-11-27T13:05:00Z'),
    });
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/xml-manager/companies/${c.id}/sync-state`,
      headers: { cookie: m.cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      companyId: c.id,
      status: 'WAITING_WINDOW',
      localUltNsu: 345,
      distNotBefore: '2026-11-27T13:05:00.000Z',
      quota: { used: 0, limit: 18 },
    });
  });

  it('401 anonymous, 403 platform, 404 other tenant, 400 invalid id', async () => {
    const a = await signIn(t, { role: 'member' });
    const b = await signIn(t, { role: 'member' });
    const p = await signIn(t, { kind: 'PLATFORM' });
    const c = await createCompany(t.db, a.tenantId!);
    await createSyncState(t.db, c);
    const url = `/api/xml-manager/companies/${c.id}/sync-state`;
    expect((await t.app.inject({ method: 'GET', url })).statusCode).toBe(401);
    expect(
      (await t.app.inject({ method: 'GET', url, headers: { cookie: p.cookie } })).statusCode,
    ).toBe(403);
    expect(
      (await t.app.inject({ method: 'GET', url, headers: { cookie: b.cookie } })).statusCode,
    ).toBe(404);
    expect(
      (
        await t.app.inject({
          method: 'GET',
          url: '/api/xml-manager/companies/abc/sync-state',
          headers: { cookie: a.cookie },
        })
      ).statusCode,
    ).toBe(400);
  });
});
