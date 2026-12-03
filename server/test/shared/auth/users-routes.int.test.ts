import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, loginAs, signIn, type TestApp } from '../../support/http.js';
import { resetDb } from '../../support/db.js';

describe('users routes', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  it('lists only the users of the admin tenant, without password hashes', async () => {
    const admin = await signIn(t, { role: 'admin' });
    await signIn(t, { role: 'member', tenantId: admin.tenantId! });
    await signIn(t, { role: 'admin' }); // other tenant
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/users',
      headers: { cookie: admin.cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().items).toHaveLength(2);
    expect(res.body).not.toContain('passwordHash');
    expect(res.body).not.toContain('$argon2id$');
  });

  it('creates a member who can then log in; duplicate e-mail → 409; short password → 400', async () => {
    const admin = await signIn(t, { role: 'admin' });
    const body = {
      email: 'Joao@Acme.com.br',
      name: 'João',
      password: 'senha-forte-123',
      role: 'member',
    };
    const created = await t.app.inject({
      method: 'POST',
      url: '/api/users',
      headers: { cookie: admin.cookie },
      payload: body,
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({
      email: 'joao@acme.com.br',
      name: 'João',
      role: 'member',
      disabledAt: null,
    });
    expect(
      await loginAs(t.app, { email: 'joao@acme.com.br', password: 'senha-forte-123' }),
    ).toMatch(/^gx_session=/);
    const dup = await t.app.inject({
      method: 'POST',
      url: '/api/users',
      headers: { cookie: admin.cookie },
      payload: body,
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error).toEqual({
      code: 'CONFLICT',
      message: 'Já existe um usuário com este e-mail.',
    });
    const short = await t.app.inject({
      method: 'POST',
      url: '/api/users',
      headers: { cookie: admin.cookie },
      payload: { ...body, email: 'x@acme.com.br', password: 'curta' },
    });
    expect(short.statusCode).toBe(400);
    expect(short.json().error.message).toBe('A senha deve ter pelo menos 10 caracteres.');
  });

  it('PATCH changes role, disabling revokes sessions, and an admin cannot demote or disable self', async () => {
    const admin = await signIn(t, { role: 'admin' });
    const member = await signIn(t, { role: 'member', tenantId: admin.tenantId! });
    const promoted = await t.app.inject({
      method: 'PATCH',
      url: `/api/users/${member.user.id}`,
      headers: { cookie: admin.cookie },
      payload: { role: 'admin' },
    });
    expect(promoted.json().role).toBe('admin');
    await t.app.inject({
      method: 'PATCH',
      url: `/api/users/${member.user.id}`,
      headers: { cookie: admin.cookie },
      payload: { disabled: true },
    });
    expect(
      (
        await t.app.inject({
          method: 'GET',
          url: '/api/auth/me',
          headers: { cookie: member.cookie },
        })
      ).statusCode,
    ).toBe(401);
    for (const payload of [{ role: 'member' }, { disabled: true }]) {
      const self = await t.app.inject({
        method: 'PATCH',
        url: `/api/users/${admin.user.id}`,
        headers: { cookie: admin.cookie },
        payload,
      });
      expect(self.statusCode).toBe(400);
      expect(self.json().error.message).toBe(
        'Você não pode remover o seu próprio acesso de administrador.',
      );
    }
  });

  it('members get 403', async () => {
    const member = await signIn(t, { role: 'member' });
    expect(
      (await t.app.inject({ method: 'GET', url: '/api/users', headers: { cookie: member.cookie } }))
        .statusCode,
    ).toBe(403);
  });
});
