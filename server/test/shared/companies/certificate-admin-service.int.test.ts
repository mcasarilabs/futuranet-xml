import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { CertificateAdminService } from '../../../src/shared/companies/certificate-service.js';
import { certificates } from '../../../src/shared/companies/tables.js';
import { decryptSecret } from '../../../src/shared/crypto/secret-box.js';
import type { AppConfig } from '../../../src/shared/config/env.js';
import { FakeClock } from '../../support/fake-clock.js';
import { closeTestDb, resetDb, testDb } from '../../support/db.js';
import { createCompany, createTenant } from '../../support/factories.js';
import { TEST_CNPJ, TEST_PFX, TEST_PFX_PASSWORD } from '../../support/test-certificate.js';

const db = testDb();
const key = Buffer.alloc(32, 9);
const config = { encryptionKey: key } as AppConfig;
afterAll(async () => {
  await closeTestDb();
});

describe('CertificateAdminService', () => {
  let clock: FakeClock;
  let svc: CertificateAdminService;
  let tenantId: string;
  beforeEach(async () => {
    await resetDb();
    clock = new FakeClock();
    svc = new CertificateAdminService({ db, clock, config });
    tenantId = (await createTenant(db)).id;
  });

  it('stores PFX and password encrypted (AES-256-GCM) and returns metadata only', async () => {
    const view = await svc.upload(tenantId, { pfx: TEST_PFX, password: TEST_PFX_PASSWORD });
    expect(view).toMatchObject({
      holderType: 'PJ',
      cnpjBase: TEST_CNPJ.slice(0, 8),
      companiesCount: 0,
    });
    expect(Object.keys(view)).not.toContain('pfxEncrypted');
    const [row] = await db.select().from(certificates).where(eq(certificates.id, view.id));
    expect(row!.pfxEncrypted.equals(TEST_PFX)).toBe(false);
    expect(decryptSecret(row!.pfxEncrypted, key).equals(TEST_PFX)).toBe(true);
    expect(decryptSecret(row!.passwordEncrypted, key).toString('utf8')).toBe(TEST_PFX_PASSWORD);
    expect(row!.keyVersion).toBe(1);
  });

  it('rejects a wrong password and an expired certificate', async () => {
    await expect(svc.upload(tenantId, { pfx: TEST_PFX, password: 'errada' })).rejects.toMatchObject(
      {
        code: 'INVALID_CERTIFICATE',
      },
    );
    clock.set(new Date('2100-01-01T00:00:00Z'));
    await expect(
      svc.upload(tenantId, { pfx: TEST_PFX, password: TEST_PFX_PASSWORD }),
    ).rejects.toMatchObject({
      code: 'INVALID_CERTIFICATE',
      status: 422,
      message: expect.stringContaining('O certificado está vencido desde '),
    });
  });

  it('rejects the same certificate twice in a tenant but allows it in another tenant', async () => {
    await svc.upload(tenantId, { pfx: TEST_PFX, password: TEST_PFX_PASSWORD });
    await expect(
      svc.upload(tenantId, { pfx: TEST_PFX, password: TEST_PFX_PASSWORD }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
      status: 409,
      message: 'Este certificado já foi enviado.',
    });
    const other = (await createTenant(db)).id;
    await expect(
      svc.upload(other, { pfx: TEST_PFX, password: TEST_PFX_PASSWORD }),
    ).resolves.toBeDefined();
  });

  it('deletes only unused certificates of the own tenant', async () => {
    const view = await svc.upload(tenantId, { pfx: TEST_PFX, password: TEST_PFX_PASSWORD });
    await createCompany(db, tenantId, { certificateId: view.id });
    expect((await svc.list(tenantId))[0]!.companiesCount).toBe(1);
    await expect(svc.remove(tenantId, view.id)).rejects.toMatchObject({
      code: 'CONFLICT',
      status: 409,
      message: 'Este certificado está vinculado a empresas e não pode ser excluído.',
    });
    const other = (await createTenant(db)).id;
    await expect(svc.remove(other, view.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Certificado não encontrado.',
    });
  });
});
