import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { TEST_ENCRYPTION_KEY, closeTestDb, resetDb, testDb } from './db.js';
import { createDocument, createSefazRequest, createSyncedCompany } from './factories.js';
import { TEST_CNPJ, TEST_PFX, TEST_PFX_PASSWORD } from './test-certificate.js';
import { decryptSecret } from '../../src/shared/crypto/secret-box.js';
import { certificates, companies } from '../../src/shared/companies/tables.js';
import { tenantSettings } from '../../src/shared/db/tables/tenant-settings.js';
import {
  xmDocuments,
  xmSefazRequests,
  xmSyncState,
} from '../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

describe('factories', () => {
  it('createSyncedCompany builds tenant, settings, certificate, company and sync state', async () => {
    const c = await createSyncedCompany(db, {
      tenant: { manualCiencia: true },
      state: { localUltNsu: 42 },
    });
    expect(c.cnpj).toBe(TEST_CNPJ);
    const [settings] = await db
      .select()
      .from(tenantSettings)
      .where(eq(tenantSettings.tenantId, c.tenantId));
    expect(settings!.manualCiencia).toBe(true);
    const [company] = await db.select().from(companies).where(eq(companies.id, c.companyId));
    expect([company!.environment, company!.uf]).toEqual([2, 'SP']);
    const [state] = await db
      .select()
      .from(xmSyncState)
      .where(eq(xmSyncState.companyId, c.companyId));
    expect([state!.status, state!.localUltNsu, state!.tenantId]).toEqual([
      'ACTIVE',
      42,
      c.tenantId,
    ]);
  });

  it('stores the test PFX and password encrypted with the test key', async () => {
    const c = await createSyncedCompany(db);
    const [cert] = await db.select().from(certificates);
    expect(cert!.fingerprintSha256).toBe(c.certificateFingerprint);
    expect(decryptSecret(cert!.pfxEncrypted, TEST_ENCRYPTION_KEY).equals(TEST_PFX)).toBe(true);
    expect(decryptSecret(cert!.passwordEncrypted, TEST_ENCRYPTION_KEY).toString('utf8')).toBe(
      TEST_PFX_PASSWORD,
    );
  });

  it('creates request-log and document rows with defaults', async () => {
    const c = await createSyncedCompany(db);
    await createSefazRequest(db, c);
    await createDocument(db, c, { nsu: 7 });
    const [req] = await db.select().from(xmSefazRequests);
    expect([req!.queryType, req!.status, req!.startedAt.toISOString()]).toEqual([
      'CONS_NSU',
      'COMPLETED',
      '2026-11-27T11:30:00.000Z',
    ]);
    const [doc] = await db.select().from(xmDocuments);
    expect([doc!.nsu, doc!.docType, doc!.sha256.length]).toEqual([7, 'RES_NFE', 64]);
  });
});
