import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, signIn, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import { createCompany, createDocument, createStoredDocument } from '../../../support/factories.js';

const KEY1 = '35261198765432000198550010004829101123456780';
const XML =
  '<?xml version="1.0" encoding="UTF-8"?><resNFe versao="1.01"><chNFe>35261198765432000198550010004829101123456780</chNFe></resNFe>';

describe('GET /documents/:id/xml', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  const get = (id: string, cookie: string) =>
    t.app.inject({
      method: 'GET',
      url: `/api/xml-manager/documents/${id}/xml`,
      headers: { cookie },
    });

  it('downloads the stored XML as an attachment named after the access key', async () => {
    const m = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, m.tenantId!);
    const doc = await createStoredDocument(
      t.db,
      { tenantId: m.tenantId!, companyId: c.id },
      { chNfe: KEY1 },
      t.storage,
      XML,
    );
    const res = await get(doc.id, m.cookie);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('application/xml; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(`attachment; filename="${KEY1}.xml"`);
    expect(res.body).toBe(XML);
  });

  it('uses the document id when there is no access key; missing file → 404', async () => {
    const m = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, m.tenantId!);
    const doc = await createStoredDocument(
      t.db,
      { tenantId: m.tenantId!, companyId: c.id },
      { chNfe: null, docType: 'UNKNOWN' },
      t.storage,
      '<x/>',
    );
    const res = await get(doc.id, m.cookie);
    expect(res.headers['content-disposition']).toBe(`attachment; filename="${doc.id}.xml"`);
    const ghostId = await createDocument(t.db, { tenantId: m.tenantId!, companyId: c.id });
    const missing = await get(ghostId, m.cookie);
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.message).toBe('Arquivo XML não encontrado no armazenamento.');
  });

  it('another tenant → 404 without file content', async () => {
    const a = await signIn(t, { role: 'member' });
    const b = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, a.tenantId!);
    const doc = await createStoredDocument(
      t.db,
      { tenantId: a.tenantId!, companyId: c.id },
      { chNfe: KEY1 },
      t.storage,
      XML,
    );
    const res = await get(doc.id, b.cookie);
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain('resNFe');
  });
});
