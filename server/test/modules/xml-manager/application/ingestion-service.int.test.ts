import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { createSyncedCompany } from '../../../support/factories.js';
import { SCHEMAS, accessKey, resEventoXml, resNfeXml } from '../../../support/nfe-docs.js';
import { EventBus } from '../../../../src/shared/events/event-bus.js';
import { IngestionService } from '../../../../src/modules/xml-manager/application/ingestion-service.js';
import {
  FsXmlStorage,
  documentStorageKey,
  type XmlStorage,
} from '../../../../src/modules/xml-manager/infra/xml-storage.js';
import { xmDocuments } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const storage = () => new FsXmlStorage(mkdtempSync(join(tmpdir(), 'gx-ingest-')));
const service = (s: XmlStorage = storage(), eventBus = new EventBus()) =>
  new IngestionService({ db, storage: s, clock: new FakeClock(), eventBus });

describe('IngestionService.ingest', () => {
  it('stores a resNFe with its metadata and file', async () => {
    const c = await createSyncedCompany(db);
    const s = storage();
    const xml = resNfeXml({ chNFe: accessKey(1) });
    const result = await db.transaction((tx) =>
      service(s).ingest(tx, { ...c, source: 'DIST_NSU' }, [
        { nsu: 1, schema: SCHEMAS.resNFe, xml },
      ]),
    );
    expect(result).toMatchObject({ inserted: 1, duplicates: 0, documentIds: [expect.any(String)] });
    const [row] = await db.select().from(xmDocuments);
    expect(row).toMatchObject({
      tenantId: c.tenantId,
      companyId: c.companyId,
      nsu: 1,
      schema: SCHEMAS.resNFe,
      docType: 'RES_NFE',
      chNfe: accessKey(1),
      cnpjEmit: '12345678000195',
      emitName: 'Fornecedor Teste Ltda',
      vNf: '1500.00',
      cSitNfe: 1,
      source: 'DIST_NSU',
      sha256: sha(xml),
      sizeBytes: Buffer.byteLength(xml),
      decodeFailed: false,
    });
    expect(row!.storageKey).toBe(
      documentStorageKey({
        tenantId: c.tenantId,
        cnpj: c.cnpj,
        docType: 'RES_NFE',
        dhEmi: row!.dhEmi,
        chNFe: accessKey(1),
        nsu: 1,
        tpEvento: null,
        nSeqEvento: null,
        sha256: sha(xml),
      }),
    );
    expect(await s.get(row!.storageKey)).toBe(xml);
  });

  it('keeps an undecodable docZip as UNKNOWN with its raw base64', async () => {
    const c = await createSyncedCompany(db);
    const s = storage();
    await db.transaction((tx) =>
      service(s).ingest(tx, { ...c, source: 'DIST_NSU' }, [
        { nsu: 2, schema: SCHEMAS.resNFe, xml: null, rawBase64: 'bm90LWd6aXA=' },
      ]),
    );
    const [row] = await db.select().from(xmDocuments);
    expect(row).toMatchObject({
      nsu: 2,
      docType: 'UNKNOWN',
      decodeFailed: true,
      chNfe: null,
      sha256: sha('bm90LWd6aXA='),
      schema: SCHEMAS.resNFe,
    });
    expect(await s.get(row!.storageKey)).toBe('bm90LWd6aXA=');
  });

  it('stores a document without NSU', async () => {
    const c = await createSyncedCompany(db);
    await db.transaction((tx) =>
      service().ingest(tx, { ...c, source: 'DIST_NSU' }, [
        { nsu: null, schema: SCHEMAS.resEvento, xml: resEventoXml({ chNFe: accessKey(3) }) },
      ]),
    );
    const [row] = await db.select().from(xmDocuments);
    expect(row).toMatchObject({
      nsu: null,
      docType: 'RES_EVENTO',
      tpEvento: '110111',
      nSeqEvento: 1,
    });
  });

  it('classifies an unknown schema as UNKNOWN without failing', async () => {
    const c = await createSyncedCompany(db);
    await db.transaction((tx) =>
      service().ingest(tx, { ...c, source: 'DIST_NSU' }, [
        { nsu: 4, schema: 'outroDoc_v1.00.xsd', xml: '<outroDoc/>' },
      ]),
    );
    const [row] = await db.select().from(xmDocuments);
    expect([row!.docType, row!.decodeFailed]).toEqual(['UNKNOWN', false]);
  });

  it('writes the file before the DB commit: a rolled-back transaction leaves only a harmless orphan file', async () => {
    const c = await createSyncedCompany(db);
    const s = storage();
    const xml = resNfeXml({ chNFe: accessKey(5) });
    await expect(
      db.transaction(async (tx) => {
        await service(s).ingest(tx, { ...c, source: 'DIST_NSU' }, [
          { nsu: 5, schema: SCHEMAS.resNFe, xml },
        ]);
        throw new Error('crash before commit');
      }),
    ).rejects.toThrow('crash before commit');
    expect(await db.select().from(xmDocuments)).toHaveLength(0);
    const key = documentStorageKey({
      tenantId: c.tenantId,
      cnpj: c.cnpj,
      docType: 'RES_NFE',
      dhEmi: new Date('2026-11-20T13:00:00Z'),
      chNFe: accessKey(5),
      nsu: 5,
      tpEvento: null,
      nSeqEvento: null,
      sha256: sha(xml),
    });
    expect(await s.get(key)).toBe(xml);
  });

  it('a storage failure aborts the ingest (and the caller’s transaction)', async () => {
    const c = await createSyncedCompany(db);
    const broken: XmlStorage = {
      put: async () => {
        throw new Error('disk full');
      },
      get: async () => '',
      exists: async () => false,
    };
    await expect(
      db.transaction((tx) =>
        service(broken).ingest(tx, { ...c, source: 'DIST_NSU' }, [
          { nsu: 6, schema: SCHEMAS.resNFe, xml: resNfeXml({ chNFe: accessKey(6) }) },
        ]),
      ),
    ).rejects.toThrow('disk full');
    expect(await db.select().from(xmDocuments)).toHaveLength(0);
  });

  it('returns events but publishes nothing until publishAfterCommit', async () => {
    const c = await createSyncedCompany(db);
    const bus = new EventBus();
    const handler = vi.fn(async () => {});
    bus.subscribe('xm.document.ingested', handler);
    const svc = service(storage(), bus);
    const result = await db.transaction((tx) =>
      svc.ingest(tx, { ...c, source: 'DIST_NSU' }, [
        { nsu: 7, schema: SCHEMAS.resNFe, xml: resNfeXml({ chNFe: accessKey(7) }) },
      ]),
    );
    expect(handler).not.toHaveBeenCalled();
    await svc.publishAfterCommit(result);
    expect(handler).toHaveBeenCalledWith({
      type: 'xm.document.ingested',
      tenantId: c.tenantId,
      companyId: c.companyId,
      documentId: result.documentIds[0],
      docType: 'RES_NFE',
      chNFe: accessKey(7),
    });
  });
});
