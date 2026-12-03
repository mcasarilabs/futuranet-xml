import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, multipartPayload, signIn, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import { createCompany, createSyncState } from '../../../support/factories.js';
import { makeZip } from '../../../support/zip.js';

const fx = (n: string) =>
  readFileSync(fileURLToPath(new URL(`../../../fixtures/import/${n}`, import.meta.url)));

describe('POST /api/xml-manager/imports', () => {
  let t: TestApp;
  beforeEach(async () => {
    await resetDb();
  });
  afterEach(() => t.close());

  async function post(
    fields: Record<string, string>,
    files: { field: string; filename: string; content: Buffer }[],
    cookie?: string,
  ) {
    const mp = multipartPayload(fields, files);
    return t.app.inject({
      method: 'POST',
      url: '/api/xml-manager/imports',
      headers: { ...mp.headers, ...(cookie ? { cookie } : {}) },
      payload: mp.payload,
    });
  }

  it('member imports a .zip into the selected company', async () => {
    t = await buildTestApp();
    const m = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, m.tenantId!);
    await createSyncState(t.db, c);
    const zip = await makeZip([
      { name: 'a.xml', content: fx('proc-nfe.xml') },
      { name: 'b.xml', content: fx('res-nfe.xml') },
    ]);
    const res = await post(
      { companyId: c.id },
      [{ field: 'file', filename: 'notas.zip', content: zip }],
      m.cookie,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ imported: 2, duplicates: 0, skipped: [] });
  });

  it('validates company and file; other tenant company → 404; anonymous → 401', async () => {
    t = await buildTestApp();
    const a = await signIn(t, { role: 'member' });
    const b = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, a.tenantId!);
    const file = [{ field: 'file', filename: 'nota.xml', content: fx('proc-nfe.xml') }];
    expect((await post({}, file, a.cookie)).json().error.message).toBe(
      'Selecione a empresa de destino da importação.',
    );
    expect((await post({ companyId: c.id }, [], a.cookie)).json().error.message).toBe(
      'Envie um arquivo .xml ou .zip.',
    );
    expect((await post({ companyId: c.id }, file, b.cookie)).statusCode).toBe(404);
    expect((await post({ companyId: c.id }, file)).statusCode).toBe(401);
  });

  it('files over the limit → 413', async () => {
    t = await buildTestApp({ importMaxBytes: 1024 });
    const m = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, m.tenantId!);
    const res = await post(
      { companyId: c.id },
      [{ field: 'file', filename: 'grande.xml', content: Buffer.alloc(4096, 0x20) }],
      m.cookie,
    );
    expect(res.statusCode).toBe(413);
    expect(res.json().error).toEqual({
      code: 'VALIDATION_FAILED',
      message: 'O arquivo excede o limite de 200 MB.',
    });
  });
});
