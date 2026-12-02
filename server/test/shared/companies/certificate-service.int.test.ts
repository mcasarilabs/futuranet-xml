import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestDb, resetDb, testConfig, testDb } from '../../support/db.js';
import { createCompany, createSyncedCompany, createTenant } from '../../support/factories.js';
import { TEST_PFX, TEST_PFX_PASSWORD } from '../../support/test-certificate.js';
import { CertificateService } from '../../../src/shared/companies/certificate-service.js';
import { AppError } from '../../../src/shared/http/errors.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

describe('CertificateService.forCompany', () => {
  it('decrypts the company certificate and exposes signing material', async () => {
    const c = await createSyncedCompany(db);
    const creds = await new CertificateService({ db, config: testConfig() }).forCompany(
      c.tenantId,
      c.companyId,
    );
    expect(creds.pfx.equals(TEST_PFX)).toBe(true);
    expect(creds.passphrase).toBe(TEST_PFX_PASSWORD);
    expect(creds.fingerprint).toBe(c.certificateFingerprint);
    expect(creds.privateKeyPem).toContain('PRIVATE KEY-----');
    expect(creds.certificatePem).toContain('-----BEGIN CERTIFICATE-----');
  });

  it('caches decrypted material by fingerprint', async () => {
    const c = await createSyncedCompany(db);
    const service = new CertificateService({ db, config: testConfig() });
    const first = await service.forCompany(c.tenantId, c.companyId);
    expect(await service.forCompany(c.tenantId, c.companyId)).toBe(first);
  });

  it('returns NOT_FOUND for a company of another tenant', async () => {
    const c = await createSyncedCompany(db);
    const other = await createTenant(db);
    await expect(
      new CertificateService({ db, config: testConfig() }).forCompany(other.id, c.companyId),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });

  it('rejects a company without certificate in pt-BR', async () => {
    const t = await createTenant(db);
    const company = await createCompany(db, t.id, { certificateId: null });
    const promise = new CertificateService({ db, config: testConfig() }).forCompany(
      t.id,
      company.id,
    );
    await expect(promise).rejects.toBeInstanceOf(AppError);
    await expect(promise).rejects.toMatchObject({
      code: 'INVALID_CERTIFICATE',
      message: 'Nenhum certificado digital vinculado a este CNPJ.',
    });
  });
});
