import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestDb, resetDb, testDb } from '../../support/db.js';
import { dbErrorText } from '../../support/db-error.js';
import { tenants } from '../../../src/shared/db/tables/tenants.js';
import { certificates, companies } from '../../../src/shared/companies/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

async function tenant(name: string): Promise<string> {
  const [row] = await db.insert(tenants).values({ name }).returning();
  return row!.id;
}

const company = (tenantId: string, environment: 1 | 2) => ({
  tenantId,
  cnpj: '12345678000195',
  legalName: 'Empresa Teste Ltda',
  uf: 'SP',
  environment,
});

describe('companies tables', () => {
  it('rejects the same CNPJ + environment in another tenant (globally unique)', async () => {
    await db.insert(companies).values(company(await tenant('A'), 1));
    expect(await dbErrorText(db.insert(companies).values(company(await tenant('B'), 1)))).toMatch(
      /companies_cnpj_environment_uq/,
    );
  });

  it('allows the same CNPJ in the other environment', async () => {
    const t = await tenant('A');
    await db.insert(companies).values(company(t, 1));
    await db.insert(companies).values(company(t, 2));
    expect(await db.select().from(companies)).toHaveLength(2);
  });

  it('defaults initial_ult_nsu to 0 and active to true', async () => {
    const [row] = await db
      .insert(companies)
      .values(company(await tenant('A'), 2))
      .returning();
    expect([row!.initialUltNsu, row!.active, row!.certificateId]).toEqual([0, true, null]);
  });

  it('round-trips encrypted blobs as Buffers', async () => {
    const [row] = await db
      .insert(certificates)
      .values({
        tenantId: await tenant('A'),
        holderType: 'PJ',
        cnpjBase: '12345678',
        commonName: 'EMPRESA TESTE:12345678000195',
        serialNumber: '01',
        fingerprintSha256: 'a'.repeat(64),
        validFrom: new Date('2026-01-01T00:00:00Z'),
        validTo: new Date('2027-01-01T00:00:00Z'),
        pfxEncrypted: Buffer.from([1, 2, 3]),
        passwordEncrypted: Buffer.from([4, 5]),
      })
      .returning();
    expect(Buffer.isBuffer(row!.pfxEncrypted)).toBe(true);
    expect([...row!.pfxEncrypted]).toEqual([1, 2, 3]);
    expect(row!.keyVersion).toBe(1);
  });
});
