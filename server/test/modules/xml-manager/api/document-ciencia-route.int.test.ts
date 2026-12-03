import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { xmManifestations } from '../../../../src/modules/xml-manager/infra/tables.js';
import { buildTestApp, signIn, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import { createCompany, createDocument, createSyncState } from '../../../support/factories.js';

const KEY2 = '35261198765432000198550010000007771876543213';

describe('POST /documents/:id/ciencia', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  it('member enqueues ciência once for an authorized resNFe (manual mode)', async () => {
    const m = await signIn(t, { role: 'member' });
    const admin = await signIn(t, { role: 'admin', tenantId: m.tenantId! });
    await t.app.inject({
      method: 'PATCH',
      url: '/api/settings',
      headers: { cookie: admin.cookie },
      payload: { manualCiencia: true },
    });
    const c = await createCompany(t.db, m.tenantId!);
    await createSyncState(t.db, c);
    const docId = await createDocument(
      t.db,
      { tenantId: m.tenantId!, companyId: c.id },
      { docType: 'RES_NFE', chNfe: KEY2, cSitNfe: 1 },
    );
    const url = `/api/xml-manager/documents/${docId}/ciencia`;
    const first = await t.app.inject({ method: 'POST', url, headers: { cookie: m.cookie } });
    expect(first.statusCode).toBe(202);
    expect(first.json()).toEqual({ status: 'ENQUEUED' });
    const again = await t.app.inject({ method: 'POST', url, headers: { cookie: m.cookie } });
    expect(again.json()).toEqual({ status: 'ALREADY_REQUESTED' });
    const rows = await t.db
      .select()
      .from(xmManifestations)
      .where(eq(xmManifestations.companyId, c.id));
    expect(rows.map((r) => [r.chNfe, r.tpEvento, r.status])).toEqual([[KEY2, '210210', 'PENDING']]);
  });

  it('procNFe or canceled summary → 422', async () => {
    const m = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, m.tenantId!);
    const procId = await createDocument(
      t.db,
      { tenantId: m.tenantId!, companyId: c.id },
      { docType: 'PROC_NFE', chNfe: KEY2 },
    );
    const res = await t.app.inject({
      method: 'POST',
      url: `/api/xml-manager/documents/${procId}/ciencia`,
      headers: { cookie: m.cookie },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().error).toEqual({
      code: 'VALIDATION_FAILED',
      message: 'A ciência da operação só pode ser registrada para resumos de NF-e autorizadas.',
    });
  });

  it('another tenant → 404 and nothing enqueued', async () => {
    const a = await signIn(t, { role: 'member' });
    const b = await signIn(t, { role: 'member' });
    const c = await createCompany(t.db, a.tenantId!);
    const docId = await createDocument(
      t.db,
      { tenantId: a.tenantId!, companyId: c.id },
      { docType: 'RES_NFE', chNfe: KEY2, cSitNfe: 1 },
    );
    expect(
      (
        await t.app.inject({
          method: 'POST',
          url: `/api/xml-manager/documents/${docId}/ciencia`,
          headers: { cookie: b.cookie },
        })
      ).statusCode,
    ).toBe(404);
    expect(await t.db.select().from(xmManifestations)).toHaveLength(0);
  });
});
