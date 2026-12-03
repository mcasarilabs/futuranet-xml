import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { users } from '../../../src/shared/db/tables/users.js';
import { buildTestApp, createUser, loginAs, type TestApp } from '../../support/http.js';
import { resetDb } from '../../support/db.js';
import { createTenant } from '../../support/factories.js';

describe('auth routes', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  async function ana() {
    const tenant = await createTenant(t.db);
    return createUser(t.db, {
      tenantId: tenant.id,
      role: 'admin',
      email: 'ana@acme.com.br',
      name: 'Ana',
      password: 'senha-forte-123',
    });
  }

  it('logs in, returns the user and sets an HttpOnly SameSite=Lax session cookie', async () => {
    const u = await ana();
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'ANA@acme.com.br', password: 'senha-forte-123' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      user: {
        id: u.id,
        kind: 'CUSTOMER',
        tenantId: u.tenantId,
        role: 'admin',
        name: 'Ana',
        email: 'ana@acme.com.br',
      },
    });
    const cookie = String([res.headers['set-cookie']].flat()[0]);
    expect(cookie).toMatch(/^gx_session=[A-Za-z0-9_-]{43};/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).not.toContain('Secure');
  });

  it.each([
    ['wrong password', 'ana@acme.com.br', 'errada-123456'],
    ['unknown e-mail', 'ninguem@acme.com.br', 'senha-forte-123'],
  ])('returns the same generic 401 for %s', async (_label, email, password) => {
    await ana();
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({
      error: { code: 'UNAUTHENTICATED', message: 'E-mail ou senha inválidos.' },
    });
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('refuses disabled users with the same generic message', async () => {
    const u = await ana();
    await t.db.update(users).set({ disabledAt: t.clock.now() }).where(eq(users.id, u.id));
    const res = await t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: u.email, password: u.password },
    });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.message).toBe('E-mail ou senha inválidos.');
  });

  it('GET /me returns the session user; logout revokes the session and clears the cookie', async () => {
    const u = await ana();
    const cookie = await loginAs(t.app, u);
    const me = await t.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } });
    expect(me.json().user.email).toBe('ana@acme.com.br');
    const out = await t.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    });
    expect(out.statusCode).toBe(204);
    expect(String([out.headers['set-cookie']].flat()[0])).toMatch(
      /^gx_session=;.*Expires=Thu, 01 Jan 1970/,
    );
    expect(
      (await t.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } })).statusCode,
    ).toBe(401);
  });
});
