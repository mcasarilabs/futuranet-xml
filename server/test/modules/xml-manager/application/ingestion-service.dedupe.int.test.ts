import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { createSyncedCompany } from '../../../support/factories.js';
import { SCHEMAS, accessKey, procNfeXml, resNfeXml } from '../../../support/nfe-docs.js';
import { EventBus } from '../../../../src/shared/events/event-bus.js';
import type { DocSource } from '../../../../src/modules/xml-manager/domain/document-types.js';
import {
  IngestionService,
  type IngestInputDoc,
} from '../../../../src/modules/xml-manager/application/ingestion-service.js';
import { FsXmlStorage } from '../../../../src/modules/xml-manager/infra/xml-storage.js';
import { xmDocuments, xmManifestations } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const svc = new IngestionService({
  db,
  storage: new FsXmlStorage(mkdtempSync(join(tmpdir(), 'gx-dedupe-'))),
  clock: new FakeClock(),
  eventBus: new EventBus(),
});
const ingest = (
  c: { tenantId: string; companyId: string; cnpj: string },
  source: DocSource,
  docs: IngestInputDoc[],
) => db.transaction((tx) => svc.ingest(tx, { ...c, source }, docs));
const KEY = accessKey(482);

describe('IngestionService dedupe, supersede and ciência', () => {
  it('PINNED: DIST_NSU then CONS_NSU then IMPORT of the same resNFe → one row, one ciência; procNFe supersedes it', async () => {
    const c = await createSyncedCompany(db);
    const res = resNfeXml({ chNFe: KEY });

    expect(
      await ingest(c, 'DIST_NSU', [{ nsu: 5, schema: SCHEMAS.resNFe, xml: res }]),
    ).toMatchObject({ inserted: 1, duplicates: 0, cienciaEnqueued: 1 });
    expect(
      await ingest(c, 'CONS_NSU', [{ nsu: 5, schema: SCHEMAS.resNFe, xml: res }]),
    ).toMatchObject({ inserted: 0, duplicates: 1, cienciaEnqueued: 0 });
    expect(
      await ingest(c, 'IMPORT', [{ nsu: null, schema: SCHEMAS.resNFe, xml: res }]),
    ).toMatchObject({ inserted: 0, duplicates: 1, cienciaEnqueued: 0 });

    const proc = await ingest(c, 'DIST_NSU', [
      { nsu: 9, schema: SCHEMAS.procNFe, xml: procNfeXml({ chNFe: KEY }) },
    ]);
    expect(proc).toMatchObject({ inserted: 1, cienciaEnqueued: 0 });

    const rows = await db.select().from(xmDocuments).where(eq(xmDocuments.chNfe, KEY));
    const resRows = rows.filter((r) => r.docType === 'RES_NFE');
    expect(resRows).toHaveLength(1);
    expect(resRows[0]!.source).toBe('DIST_NSU');
    expect(resRows[0]!.supersededBy).toBe(proc.documentIds[0]);
    expect(rows.find((r) => r.docType === 'PROC_NFE')!.supersededBy).toBeNull();
    const manifestations = await db.select().from(xmManifestations);
    expect(manifestations).toHaveLength(1);
    expect(manifestations[0]).toMatchObject({
      chNfe: KEY,
      status: 'PENDING',
      tpEvento: '210210',
      documentId: resRows[0]!.id,
    });
  });

  it('links a resNFe that arrives after its procNFe', async () => {
    const c = await createSyncedCompany(db);
    const proc = await ingest(c, 'IMPORT', [
      { nsu: null, schema: SCHEMAS.procNFe, xml: procNfeXml({ chNFe: KEY }) },
    ]);
    const res = await ingest(c, 'DIST_NSU', [
      { nsu: 3, schema: SCHEMAS.resNFe, xml: resNfeXml({ chNFe: KEY }) },
    ]);
    const [row] = await db
      .select()
      .from(xmDocuments)
      .where(eq(xmDocuments.id, res.documentIds[0]!));
    expect(row!.supersededBy).toBe(proc.documentIds[0]);
  });

  it('does not auto-enqueue ciência when the tenant uses manual ciência', async () => {
    const c = await createSyncedCompany(db, { tenant: { manualCiencia: true } });
    expect(
      (
        await ingest(c, 'DIST_NSU', [
          { nsu: 1, schema: SCHEMAS.resNFe, xml: resNfeXml({ chNFe: KEY }) },
        ])
      ).cienciaEnqueued,
    ).toBe(0);
    expect(await db.select().from(xmManifestations)).toHaveLength(0);
  });

  it.each([2, 3] as const)('does not enqueue ciência for cSitNFe=%i', async (cSitNFe) => {
    const c = await createSyncedCompany(db);
    expect(
      (
        await ingest(c, 'DIST_NSU', [
          { nsu: 1, schema: SCHEMAS.resNFe, xml: resNfeXml({ chNFe: KEY, cSitNFe }) },
        ])
      ).cienciaEnqueued,
    ).toBe(0);
  });

  it('enqueues ciência for a resNFe from any source (consChNFe and import too)', async () => {
    const c = await createSyncedCompany(db);
    expect(
      (
        await ingest(c, 'CONS_CH_NFE', [
          { nsu: 11, schema: SCHEMAS.resNFe, xml: resNfeXml({ chNFe: accessKey(1) }) },
        ])
      ).cienciaEnqueued,
    ).toBe(1);
    expect(
      (
        await ingest(c, 'IMPORT', [
          { nsu: null, schema: SCHEMAS.resNFe, xml: resNfeXml({ chNFe: accessKey(2) }) },
        ])
      ).cienciaEnqueued,
    ).toBe(1);
  });

  it('treats a missing tenant_settings row as automatic ciência', async () => {
    const c = await createSyncedCompany(db);
    await db.execute(sql`delete from tenant_settings`);
    expect(
      (
        await ingest(c, 'DIST_NSU', [
          { nsu: 1, schema: SCHEMAS.resNFe, xml: resNfeXml({ chNFe: KEY }) },
        ])
      ).cienciaEnqueued,
    ).toBe(1);
  });
});
