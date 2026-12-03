import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { ImportService } from '../../../../src/modules/xml-manager/application/import-service.js';
import { IngestionService } from '../../../../src/modules/xml-manager/application/ingestion-service.js';
import { FsXmlStorage } from '../../../../src/modules/xml-manager/infra/xml-storage.js';
import { xmDocuments, xmSyncState } from '../../../../src/modules/xml-manager/infra/tables.js';
import { EventBus } from '../../../../src/shared/events/event-bus.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createCompany, createSyncState, createTenant } from '../../../support/factories.js';

const db = testDb();
afterAll(async () => {
  await closeTestDb();
});
const importFixture = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../../fixtures/import/${name}`, import.meta.url)));
const KEY1 = '35261198765432000198550010004829101123456780';

describe('ImportService (.xml)', () => {
  let svc: ImportService;
  let storage: FsXmlStorage;
  let tenantId: string;
  let companyId: string;
  beforeEach(async () => {
    await resetDb();
    storage = new FsXmlStorage(mkdtempSync(join(tmpdir(), 'gx-import-')));
    const ingestion = new IngestionService({
      db,
      storage,
      clock: new FakeClock(),
      eventBus: new EventBus(),
    });
    svc = new ImportService({ db, ingestion });
    tenantId = (await createTenant(db)).id;
    const company = await createCompany(db, tenantId, { cnpj: '12345678000195' });
    companyId = company.id;
    await createSyncState(db, company, { localUltNsu: 50 });
  });

  it('imports a procNFe with source IMPORT, stores the file and leaves local_ult_nsu untouched', async () => {
    const r = await svc.importFile(tenantId, companyId, {
      fileName: 'nota.xml',
      content: importFixture('proc-nfe.xml'),
    });
    expect(r).toEqual({ imported: 1, duplicates: 0, skipped: [] });
    const [doc] = await db.select().from(xmDocuments).where(eq(xmDocuments.companyId, companyId));
    expect(doc).toMatchObject({
      docType: 'PROC_NFE',
      source: 'IMPORT',
      chNfe: KEY1,
      nsu: null,
      vNf: '1234.56',
    });
    expect(await storage.exists(doc!.storageKey)).toBe(true);
    const [state] = await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId));
    expect(state!.localUltNsu).toBe(50);
  });

  it('counts the same file imported twice as a duplicate', async () => {
    await svc.importFile(tenantId, companyId, {
      fileName: 'nota.xml',
      content: importFixture('proc-nfe.xml'),
    });
    expect(
      await svc.importFile(tenantId, companyId, {
        fileName: 'nota.xml',
        content: importFixture('proc-nfe.xml'),
      }),
    ).toEqual({ imported: 0, duplicates: 1, skipped: [] });
  });

  it('reports skipped files with pt-BR reasons', async () => {
    expect(
      await svc.importFile(tenantId, companyId, {
        fileName: 'cte.xml',
        content: importFixture('cte.xml'),
      }),
    ).toEqual({
      imported: 0,
      duplicates: 0,
      skipped: [
        {
          fileName: 'cte.xml',
          reason: 'UNSUPPORTED_TYPE',
          message:
            'Tipo de documento não suportado. Aceitos: NF-e (procNFe/nfeProc), resumo de NF-e (resNFe), resumo de evento (resEvento) e evento (procEventoNFe).',
        },
      ],
    });
    expect(
      (
        await svc.importFile(tenantId, companyId, {
          fileName: 'ruim.xml',
          content: Buffer.from('<a>'),
        })
      ).skipped,
    ).toEqual([
      { fileName: 'ruim.xml', reason: 'INVALID_XML', message: 'O arquivo não é um XML válido.' },
    ]);
    expect(
      (
        await svc.importFile(tenantId, companyId, {
          fileName: 'nota.pdf',
          content: Buffer.from('%PDF'),
        })
      ).skipped,
    ).toEqual([
      {
        fileName: 'nota.pdf',
        reason: 'NOT_XML',
        message: 'Apenas arquivos .xml ou .zip são aceitos.',
      },
    ]);
  });

  it('refuses a company of another tenant with 404', async () => {
    const other = (await createTenant(db)).id;
    await expect(
      svc.importFile(other, companyId, {
        fileName: 'nota.xml',
        content: importFixture('proc-nfe.xml'),
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404, message: 'Empresa não encontrada.' });
  });
});
