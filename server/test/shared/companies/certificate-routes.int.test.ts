import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, multipartPayload, signIn, type TestApp } from '../../support/http.js';
import { resetDb } from '../../support/db.js';
import { TEST_CNPJ, TEST_PFX, TEST_PFX_PASSWORD } from '../../support/test-certificate.js';

describe('certificates routes', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  const upload = (cookie: string, fields: Record<string, string>, withFile = true) => {
    const mp = multipartPayload(
      fields,
      withFile ? [{ field: 'file', filename: 'empresa.pfx', content: TEST_PFX }] : [],
    );
    return t.app.inject({
      method: 'POST',
      url: '/api/certificates',
      headers: { ...mp.headers, cookie },
      payload: mp.payload,
    });
  };

  it('admin uploads, lists and deletes a certificate', async () => {
    const admin = await signIn(t, { role: 'admin' });
    const up = await upload(admin.cookie, { password: TEST_PFX_PASSWORD });
    expect(up.statusCode).toBe(201);
    expect(up.json()).toMatchObject({ holderType: 'PJ', cnpjBase: TEST_CNPJ.slice(0, 8) });
    expect(up.body).not.toContain(TEST_PFX_PASSWORD);
    const list = await t.app.inject({
      method: 'GET',
      url: '/api/certificates',
      headers: { cookie: admin.cookie },
    });
    expect(list.json().items).toHaveLength(1);
    const del = await t.app.inject({
      method: 'DELETE',
      url: `/api/certificates/${up.json().id}`,
      headers: { cookie: admin.cookie },
    });
    expect(del.statusCode).toBe(204);
  });

  it('missing file or password → 400 with pt-BR message', async () => {
    const admin = await signIn(t, { role: 'admin' });
    for (const res of [
      await upload(admin.cookie, {}),
      await upload(admin.cookie, { password: 'x' }, false),
    ]) {
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toEqual({
        code: 'VALIDATION_FAILED',
        message: 'Envie o arquivo do certificado (.pfx ou .p12) e a senha.',
      });
    }
  });

  it('member cannot upload (403); anonymous cannot list (401)', async () => {
    const member = await signIn(t, { role: 'member' });
    expect((await upload(member.cookie, { password: TEST_PFX_PASSWORD })).statusCode).toBe(403);
    expect((await t.app.inject({ method: 'GET', url: '/api/certificates' })).statusCode).toBe(401);
  });
});
