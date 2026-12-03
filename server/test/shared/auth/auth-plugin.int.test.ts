import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  requireAdmin,
  requireCustomer,
  requireUser,
} from '../../../src/shared/auth/auth-plugin.js';
import { SessionService } from '../../../src/shared/auth/session-service.js';
import { buildTestApp, createUser, type TestApp } from '../../support/http.js';
import { resetDb } from '../../support/db.js';
import { createTenant } from '../../support/factories.js';

describe('auth plugin', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
    t.app.get('/api/_test/user', async (req) => requireUser(req));
    t.app.get('/api/_test/customer', async (req) => requireCustomer(req));
    t.app.get('/api/_test/admin', async (req) => requireAdmin(req));
    t.app.post('/api/_test/echo', async () => ({ ok: true }));
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  async function cookieFor(o: { kind?: 'CUSTOMER' | 'PLATFORM'; role?: 'admin' | 'member' }) {
    const tenantId = o.kind === 'PLATFORM' ? null : (await createTenant(t.db)).id;
    const user = await createUser(t.db, {
      tenantId,
      kind: o.kind ?? 'CUSTOMER',
      role: o.role ?? 'member',
    });
    const { token } = await new SessionService(t.db, t.clock, t.config).create(user.id);
    return { user, cookie: `gx_session=${token}` };
  }

  it('returns 401 UNAUTHENTICATED without a session cookie', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/_test/user' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Sessão expirada ou inválida. Faça login novamente.',
      },
    });
  });

  it('returns 401 for an unknown token', async () => {
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/_test/user',
      headers: { cookie: 'gx_session=nope' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('requireCustomer returns user and tenantId for a CUSTOMER member', async () => {
    const { user, cookie } = await cookieFor({ role: 'member' });
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/_test/customer',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().tenantId).toBe(user.tenantId);
    expect(res.json().user.role).toBe('member');
  });

  it('requireAdmin returns 403 FORBIDDEN for a member', async () => {
    const { cookie } = await cookieFor({ role: 'member' });
    const res = await t.app.inject({ method: 'GET', url: '/api/_test/admin', headers: { cookie } });
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toEqual({
      code: 'FORBIDDEN',
      message: 'Você não tem permissão para realizar esta ação.',
    });
  });

  it('PLATFORM users pass requireUser but get 403 on customer routes', async () => {
    const { cookie } = await cookieFor({ kind: 'PLATFORM', role: 'admin' });
    expect(
      (await t.app.inject({ method: 'GET', url: '/api/_test/user', headers: { cookie } }))
        .statusCode,
    ).toBe(200);
    expect(
      (await t.app.inject({ method: 'GET', url: '/api/_test/customer', headers: { cookie } }))
        .statusCode,
    ).toBe(403);
  });

  it('rejects mutating requests whose content-type is not JSON or multipart (CSRF guard)', async () => {
    const bad = await t.app.inject({
      method: 'POST',
      url: '/api/_test/echo',
      headers: { 'content-type': 'text/plain' },
      payload: 'x',
    });
    expect(bad.statusCode).toBe(415);
    expect(bad.json().error).toEqual({
      code: 'VALIDATION_FAILED',
      message: 'Formato de requisição não suportado. Envie os dados em JSON.',
    });
    const ok = await t.app.inject({ method: 'POST', url: '/api/_test/echo', payload: { a: 1 } });
    expect(ok.statusCode).toBe(200);
    const empty = await t.app.inject({ method: 'POST', url: '/api/_test/echo' });
    expect(empty.statusCode).toBe(200);
  });
});
