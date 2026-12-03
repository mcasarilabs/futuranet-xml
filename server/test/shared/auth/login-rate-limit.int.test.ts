import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../../src/shared/config/env.js';
import { buildTestApp, createUser, type TestApp } from '../../support/http.js';
import { resetDb } from '../../support/db.js';
import { createTenant } from '../../support/factories.js';

describe('login hardening', () => {
  let t: TestApp;
  beforeEach(async () => {
    await resetDb();
  });
  afterEach(() => t.close());

  const login = (email: string, password: string) =>
    t.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password },
      remoteAddress: '10.0.0.1',
    });

  it('allows 5 attempts per e-mail+IP in 15 minutes and answers the 6th with 429', async () => {
    t = await buildTestApp();
    const u = await createUser(t.db, {
      tenantId: (await createTenant(t.db)).id,
      password: 'senha-forte-123',
    });
    for (let i = 0; i < 5; i++) expect((await login(u.email, 'errada-0000')).statusCode).toBe(401);
    const sixth = await login(u.email, 'senha-forte-123');
    expect(sixth.statusCode).toBe(429);
    expect(sixth.json()).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: 'Muitas tentativas de login. Aguarde 15 minutos e tente novamente.',
      },
    });
    expect((await login('outro@example.com', 'errada-0000')).statusCode).toBe(401);
  });

  it('marks the session cookie Secure when NODE_ENV=production', async () => {
    t = await buildTestApp({ config: { nodeEnv: 'production' } });
    const u = await createUser(t.db, { tenantId: (await createTenant(t.db)).id });
    const res = await login(u.email, u.password);
    expect(String([res.headers['set-cookie']].flat()[0])).toContain('Secure');
  });

  it('reads nodeEnv from NODE_ENV', () => {
    t = { close: async () => undefined } as TestApp;
    const env = { ...process.env, APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
    expect(loadConfig({ ...env, NODE_ENV: 'production' }).nodeEnv).toBe('production');
    expect(loadConfig({ ...env, NODE_ENV: undefined }).nodeEnv).toBe('development');
  });
});
