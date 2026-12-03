import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ExportService } from '../../../../src/modules/xml-manager/application/export-service.js';
import { msg } from '../../../../src/shared/i18n/messages.pt-BR.js';
import { buildTestApp, signIn, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import { createCompany, createStoredDocument } from '../../../support/factories.js';
import { readZip } from '../../../support/zip.js';

const KEY1 = '35261198765432000198550010004829101123456780';
const KEY2 = '35261198765432000198550010000007771876543213';

describe('POST /documents/export', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  async function seed() {
    const m = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, m.tenantId!, { cnpj: '12345678000195' });
    const ctx = { tenantId: m.tenantId!, companyId: c.id };
    const proc = await createStoredDocument(
      t.db,
      ctx,
      { docType: 'PROC_NFE', chNfe: KEY1 },
      t.storage,
      '<nfeProc/>',
    );
    const res = await createStoredDocument(
      t.db,
      ctx,
      { docType: 'RES_NFE', chNfe: KEY2 },
      t.storage,
      '<resNFe/>',
    );
    const ev = await createStoredDocument(
      t.db,
      ctx,
      { docType: 'PROC_EVENTO', chNfe: KEY1, tpEvento: '110111', nSeqEvento: 1 },
      t.storage,
      '<procEventoNFe/>',
    );
    const exp = (payload: object, cookie = m.cookie) =>
      t.app.inject({
        method: 'POST',
        url: '/api/xml-manager/documents/export',
        headers: { cookie },
        payload,
      });
    return { m, c, proc, res, ev, exp };
  }

  it('streams a ZIP with the selected documents', async () => {
    const { proc, res, exp } = await seed();
    const r = await exp({ ids: [proc.id, res.id] });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('application/zip');
    expect(r.headers['content-disposition']).toBe('attachment; filename="xmls-20261127-0900.zip"');
    const entries = (await readZip(r.rawPayload)).sort((a, b) => a.name.localeCompare(b.name));
    expect(entries.map((e) => [e.name, e.content.toString()])).toEqual([
      [`12345678000195/nfe/${KEY1}.xml`, '<nfeProc/>'],
      [`12345678000195/resumos/${KEY2}.xml`, '<resNFe/>'],
    ]);
  });

  it('exports by filter', async () => {
    const { exp } = await seed();
    const r = await exp({ filter: { docType: 'PROC_EVENTO' } });
    expect((await readZip(r.rawPayload)).map((e) => e.name)).toEqual([
      `12345678000195/eventos/${KEY1}-110111-1.xml`,
    ]);
  });

  it('PINNED isolation: ids of another tenant → 404 and no ZIP', async () => {
    const { proc } = await seed();
    const b = await signIn(t, { role: 'member' });
    const r = await t.app.inject({
      method: 'POST',
      url: '/api/xml-manager/documents/export',
      headers: { cookie: b.cookie },
      payload: { ids: [proc.id] },
    });
    expect(r.statusCode).toBe(404);
    expect(r.headers['content-type']).toContain('application/json');
    expect(r.json().error).toEqual({
      code: 'NOT_FOUND',
      message: 'Um ou mais documentos não foram encontrados.',
    });
  });

  it('requires a selection; empty result → 400', async () => {
    const { exp } = await seed();
    expect((await exp({})).json().error.message).toBe(
      'Informe os documentos ou um filtro para exportar.',
    );
    expect((await exp({ filter: { chNFe: '1'.repeat(44) } })).json().error.message).toBe(
      'Nenhum documento encontrado para exportar.',
    );
  });

  it('enforces the file limit (5.000 in production)', async () => {
    const { m } = await seed();
    const svc = new ExportService({ db: t.db, storage: t.storage, clock: t.clock, maxFiles: 2 });
    await expect(svc.createZip(m.tenantId!, { filter: {} })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      status: 400,
      details: { limit: 2 },
    });
    expect(msg('export.tooMany', { max: '5.000' })).toBe(
      'A exportação está limitada a 5.000 arquivos. Refine os filtros e tente novamente.',
    );
  });
});
