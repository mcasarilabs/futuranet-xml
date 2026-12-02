import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createSyncedCompany, createTenant } from '../../../support/factories.js';
import {
  DocumentRepo,
  type NewDocument,
} from '../../../../src/modules/xml-manager/infra/document-repo.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const KEY = '35261112345678000195550010000000011000000014';
const doc = (companyId: string, o: Partial<NewDocument> = {}): NewDocument => ({
  companyId,
  nsu: 1,
  schema: 'resNFe_v1.01.xsd',
  docType: 'RES_NFE',
  chNfe: KEY,
  storageKey: 'k.xml',
  sha256: 'a'.repeat(64),
  sizeBytes: 10,
  source: 'DIST_NSU',
  ...o,
});

describe('DocumentRepo', () => {
  it('ignores a duplicate (company, nsu) and a duplicate (company, sha256)', async () => {
    const c = await createSyncedCompany(db);
    const repo = new DocumentRepo(db);
    expect(await repo.insert(c.tenantId, doc(c.companyId))).toEqual(expect.any(String));
    expect(await repo.insert(c.tenantId, doc(c.companyId, { sha256: 'b'.repeat(64) }))).toBeNull();
    expect(await repo.insert(c.tenantId, doc(c.companyId, { nsu: 2 }))).toBeNull();
  });

  it('allows many rows without NSU', async () => {
    const c = await createSyncedCompany(db);
    const repo = new DocumentRepo(db);
    expect(
      await repo.insert(c.tenantId, doc(c.companyId, { nsu: null, sha256: 'c'.repeat(64) })),
    ).not.toBeNull();
    expect(
      await repo.insert(c.tenantId, doc(c.companyId, { nsu: null, sha256: 'd'.repeat(64) })),
    ).not.toBeNull();
  });

  it('allows the same document for another company', async () => {
    const a = await createSyncedCompany(db);
    const b = await createSyncedCompany(db, { company: { cnpj: '11222333000181' } });
    const repo = new DocumentRepo(db);
    await repo.insert(a.tenantId, doc(a.companyId));
    expect(await repo.insert(b.tenantId, doc(b.companyId))).not.toBeNull();
  });

  it('finds an existing row by NSU or by sha256', async () => {
    const c = await createSyncedCompany(db);
    const repo = new DocumentRepo(db);
    const id = await repo.insert(c.tenantId, doc(c.companyId, { nsu: 9 }));
    expect(
      await repo.findExisting(c.tenantId, c.companyId, { nsu: 9, sha256: 'z'.repeat(64) }),
    ).toEqual({ id });
    expect(
      await repo.findExisting(c.tenantId, c.companyId, { nsu: null, sha256: 'a'.repeat(64) }),
    ).toEqual({ id });
    expect(
      await repo.findExisting(c.tenantId, c.companyId, { nsu: 10, sha256: 'z'.repeat(64) }),
    ).toBeNull();
  });

  it('links RES_NFE rows to the PROC_NFE of the same key', async () => {
    const c = await createSyncedCompany(db);
    const repo = new DocumentRepo(db);
    const res = (await repo.insert(c.tenantId, doc(c.companyId)))!;
    const proc = (await repo.insert(
      c.tenantId,
      doc(c.companyId, {
        nsu: 2,
        docType: 'PROC_NFE',
        schema: 'procNFe_v4.00.xsd',
        sha256: 'e'.repeat(64),
      }),
    ))!;
    expect(await repo.linkSuperseded(c.tenantId, c.companyId, KEY, proc)).toBe(1);
    expect((await repo.getById(c.tenantId, res))!.supersededBy).toBe(proc);
    expect((await repo.getById(c.tenantId, proc))!.supersededBy).toBeNull();
    expect(
      (await repo.findByChNfe(c.tenantId, c.companyId, KEY, 'PROC_NFE')).map((d) => d.id),
    ).toEqual([proc]);
  });

  it('never returns another tenant’s document', async () => {
    const c = await createSyncedCompany(db);
    const id = (await new DocumentRepo(db).insert(c.tenantId, doc(c.companyId)))!;
    expect(await new DocumentRepo(db).getById((await createTenant(db)).id, id)).toBeNull();
  });
});
