import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, signIn, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import { createCompany } from '../../../support/factories.js';

describe('GET /api/xml-manager/dashboard', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  it('defaults to the current São Paulo month', async () => {
    const m = await signIn(t, { role: 'member' });
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/xml-manager/dashboard',
      headers: { cookie: m.cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().period).toEqual({ fromDay: '2026-11-01', toDay: '2026-11-30' });
    expect(res.json().daily).toHaveLength(30);
    expect(Object.keys(res.json()).sort()).toEqual([
      'companies',
      'daily',
      'kpis',
      'latestDocuments',
      'latestEvents',
      'period',
      'sefazHealth',
    ]);
  });

  it('accepts a custom period and rejects invalid ones', async () => {
    const m = await signIn(t, { role: 'member' });
    const get = (q: string) =>
      t.app.inject({
        method: 'GET',
        url: `/api/xml-manager/dashboard${q}`,
        headers: { cookie: m.cookie },
      });
    expect((await get('?from=2026-11-10&to=2026-11-16')).json().daily).toHaveLength(7);
    const bad = await get('?from=2026-11-16&to=2026-11-10');
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toEqual({
      code: 'VALIDATION_FAILED',
      message: 'O período informado é inválido.',
    });
    expect((await get('?from=2026-11-10')).statusCode).toBe(400);
  });

  it('companyId of another tenant → 404; anonymous → 401', async () => {
    const a = await signIn(t, { role: 'member' });
    const b = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, a.tenantId!);
    expect(
      (
        await t.app.inject({
          method: 'GET',
          url: `/api/xml-manager/dashboard?companyId=${c.id}`,
          headers: { cookie: b.cookie },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await t.app.inject({ method: 'GET', url: '/api/xml-manager/dashboard' })).statusCode,
    ).toBe(401);
  });
});
