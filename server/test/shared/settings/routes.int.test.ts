import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, signIn, type TestApp } from '../../support/http.js';
import { resetDb } from '../../support/db.js';

describe('settings routes', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  it('defaults to automatic ciência (manualCiencia=false)', async () => {
    const m = await signIn(t, { role: 'member' });
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/settings',
      headers: { cookie: m.cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ manualCiencia: false });
  });

  it('admin enables manual ciência only for the own tenant', async () => {
    const a = await signIn(t, { role: 'admin' });
    const b = await signIn(t, { role: 'admin' });
    const patch = await t.app.inject({
      method: 'PATCH',
      url: '/api/settings',
      headers: { cookie: a.cookie },
      payload: { manualCiencia: true },
    });
    expect(patch.json()).toEqual({ manualCiencia: true });
    expect(
      (
        await t.app.inject({ method: 'GET', url: '/api/settings', headers: { cookie: a.cookie } })
      ).json(),
    ).toEqual({ manualCiencia: true });
    expect(
      (
        await t.app.inject({ method: 'GET', url: '/api/settings', headers: { cookie: b.cookie } })
      ).json(),
    ).toEqual({ manualCiencia: false });
  });

  it('member PATCH → 403, anonymous → 401, bad body → 400', async () => {
    const m = await signIn(t, { role: 'member' });
    expect(
      (
        await t.app.inject({
          method: 'PATCH',
          url: '/api/settings',
          headers: { cookie: m.cookie },
          payload: { manualCiencia: true },
        })
      ).statusCode,
    ).toBe(403);
    expect((await t.app.inject({ method: 'GET', url: '/api/settings' })).statusCode).toBe(401);
    const a = await signIn(t, { role: 'admin' });
    expect(
      (
        await t.app.inject({
          method: 'PATCH',
          url: '/api/settings',
          headers: { cookie: a.cookie },
          payload: { manualCiencia: 'sim' },
        })
      ).statusCode,
    ).toBe(400);
  });
});
