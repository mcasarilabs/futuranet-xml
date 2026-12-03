import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { ImportService } from '../../../../src/modules/xml-manager/application/import-service.js';
import { IngestionService } from '../../../../src/modules/xml-manager/application/ingestion-service.js';
import { FsXmlStorage } from '../../../../src/modules/xml-manager/infra/xml-storage.js';
import { xmDocuments, xmManifestations } from '../../../../src/modules/xml-manager/infra/tables.js';
import { EventBus } from '../../../../src/shared/events/event-bus.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createCompany, createSyncState, createTenant } from '../../../support/factories.js';
import { makeZip } from '../../../support/zip.js';

const db = testDb();
afterAll(async () => {
  await closeTestDb();
});
const fx = (n: string) =>
  readFileSync(fileURLToPath(new URL(`../../../fixtures/import/${n}`, import.meta.url)));
const KEY1 = '35261198765432000198550010004829101123456780';
const KEY2 = '35261198765432000198550010000007771876543213';

describe('import: zip + de-duplication across sources (Review Focus 4)', () => {
  let ingestion: IngestionService;
  let svc: ImportService;
  let tenantId: string;
  let companyId: string;
  const ctx = (source: 'DIST_NSU' | 'CONS_NSU') => ({
    tenantId,
    companyId,
    cnpj: '12345678000195',
    source,
  });

  beforeEach(async () => {
    await resetDb();
    const storage = new FsXmlStorage(mkdtempSync(join(tmpdir(), 'gx-import-')));
    ingestion = new IngestionService({
      db,
      storage,
      clock: new FakeClock(),
      eventBus: new EventBus(),
    });
    svc = new ImportService({ db, ingestion });
    tenantId = (await createTenant(db)).id;
    const company = await createCompany(db, tenantId, { cnpj: '12345678000195' });
    companyId = company.id;
    await createSyncState(db, company);
  });

  it('imports the .xml entries of a .zip and reports the rest', async () => {
    const zip = await makeZip([
      { name: 'nfe/proc-nfe.xml', content: fx('proc-nfe.xml') },
      { name: 'nfe/RES-NFE.XML', content: fx('res-nfe.xml') },
      { name: 'cte.xml', content: fx('cte.xml') },
      { name: 'leia-me.txt', content: 'ignorar' },
    ]);
    const r = await svc.importFile(tenantId, companyId, { fileName: 'notas.zip', content: zip });
    expect(r.imported).toBe(2);
    expect(r.duplicates).toBe(0);
    expect(r.skipped.map((s) => [s.fileName, s.reason])).toEqual([
      ['notas.zip/cte.xml', 'UNSUPPORTED_TYPE'],
      ['notas.zip/leia-me.txt', 'NOT_XML'],
    ]);
  });

  it('a corrupt .zip is reported as INVALID_ZIP', async () => {
    expect(
      await svc.importFile(tenantId, companyId, {
        fileName: 'quebrado.zip',
        content: Buffer.from('PK\u0003\u0004lixo'),
      }),
    ).toEqual({
      imported: 0,
      duplicates: 0,
      skipped: [
        {
          fileName: 'quebrado.zip',
          reason: 'INVALID_ZIP',
          message: 'O arquivo .zip está corrompido ou não pôde ser lido.',
        },
      ],
    });
  });

  it('PINNED: importing a document already received via DIST_NSU yields duplicates=1 and one row', async () => {
    await db.transaction((tx) =>
      ingestion.ingest(tx, ctx('DIST_NSU'), [
        { nsu: 101, schema: 'procNFe_v4.00.xsd', xml: fx('proc-nfe.xml').toString('utf8') },
      ]),
    );
    expect(
      await svc.importFile(tenantId, companyId, {
        fileName: 'nota.xml',
        content: fx('proc-nfe.xml'),
      }),
    ).toEqual({ imported: 0, duplicates: 1, skipped: [] });
    const rows = await db
      .select()
      .from(xmDocuments)
      .where(and(eq(xmDocuments.companyId, companyId), eq(xmDocuments.chNfe, KEY1)));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.source).toBe('DIST_NSU');
  });

  it('PINNED: a re-formatted copy (different sha256) is still a duplicate', async () => {
    await db.transaction((tx) =>
      ingestion.ingest(tx, ctx('DIST_NSU'), [
        { nsu: 101, schema: 'procNFe_v4.00.xsd', xml: fx('proc-nfe.xml').toString('utf8') },
      ]),
    );
    const reformatted = fx('proc-nfe.xml').toString('utf8').replace(/>\s+</g, '><');
    expect(
      await svc.importFile(tenantId, companyId, {
        fileName: 'nota.xml',
        content: Buffer.from(reformatted),
      }),
    ).toMatchObject({ imported: 0, duplicates: 1 });
  });

  it('PINNED: resNFe via DIST_NSU, then procNFe imported → link set, ciência never duplicated', async () => {
    const resXml = fx('res-nfe.xml').toString('utf8');
    await db.transaction((tx) =>
      ingestion.ingest(tx, ctx('DIST_NSU'), [
        { nsu: 102, schema: 'resNFe_v1.01.xsd', xml: resXml },
      ]),
    );
    const procForKey2 = fx('proc-nfe.xml').toString('utf8').replaceAll(KEY1, KEY2);
    expect(
      await svc.importFile(tenantId, companyId, {
        fileName: 'proc.xml',
        content: Buffer.from(procForKey2),
      }),
    ).toMatchObject({ imported: 1, duplicates: 0 });
    expect(
      await svc.importFile(tenantId, companyId, {
        fileName: 'res.xml',
        content: Buffer.from(resXml),
      }),
    ).toMatchObject({ imported: 0, duplicates: 1 });
    const docs = await db
      .select()
      .from(xmDocuments)
      .where(and(eq(xmDocuments.companyId, companyId), eq(xmDocuments.chNfe, KEY2)));
    const res = docs.find((d) => d.docType === 'RES_NFE')!;
    const proc = docs.find((d) => d.docType === 'PROC_NFE')!;
    expect(docs).toHaveLength(2);
    expect(res.supersededBy).toBe(proc.id);
    const manifestations = await db
      .select()
      .from(xmManifestations)
      .where(and(eq(xmManifestations.companyId, companyId), eq(xmManifestations.chNfe, KEY2)));
    expect(manifestations.length).toBeLessThanOrEqual(1);
  });
});
