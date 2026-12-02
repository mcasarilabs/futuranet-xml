import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeTestDb, resetDb, testConfig, testDb } from '../../../support/db.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { FakeSefazTransport } from '../../../support/fake-sefaz-transport.js';
import { createSyncedCompany } from '../../../support/factories.js';
import { distSoapBody } from '../../../support/fixtures.js';
import { SCHEMAS, accessKey, resEventoXml, resNfeXml } from '../../../support/nfe-docs.js';
import { plusMin } from '../../../support/sync-state.js';
import { TEST_CNPJ } from '../../../support/test-certificate.js';
import { CertificateService } from '../../../../src/shared/companies/certificate-service.js';
import { EventBus } from '../../../../src/shared/events/event-bus.js';
import { DistSyncService } from '../../../../src/modules/xml-manager/application/dist-sync-service.js';
import { IngestionService } from '../../../../src/modules/xml-manager/application/ingestion-service.js';
import { SefazGateway } from '../../../../src/modules/xml-manager/application/sefaz-gateway.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';
import { xmDocuments, xmSefazRequests } from '../../../../src/modules/xml-manager/infra/tables.js';
import { FsXmlStorage } from '../../../../src/modules/xml-manager/infra/xml-storage.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

function setup() {
  const config = testConfig();
  const clock = new FakeClock();
  const transport = new FakeSefazTransport();
  const eventBus = new EventBus();
  const logger = pino({ level: 'silent' });
  const gateway = new SefazGateway({
    db,
    clock,
    config,
    transport,
    certificates: new CertificateService({ db, config }),
  });
  const ingestion = new IngestionService({
    db,
    storage: new FsXmlStorage(mkdtempSync(join(tmpdir(), 'gx-dist-'))),
    clock,
    eventBus,
  });
  return {
    transport,
    eventBus,
    logger,
    service: new DistSyncService({ db, clock, config, gateway, ingestion, logger }),
  };
}
const leased = { leaseOwner: 'w1', leaseUntil: plusMin(1) };

describe('DistSyncService.runForCompany', () => {
  it('137 → WAITING_WINDOW for 65 minutes, request built from local NSU', async () => {
    const c = await createSyncedCompany(db, { state: { localUltNsu: 41, ...leased } });
    const { transport, service } = setup();
    transport.enqueue(
      distSoapBody({
        cStat: '137',
        xMotivo: 'Nenhum documento localizado',
        ultNsu: 41,
        maxNsu: 41,
      }),
    );
    expect(await service.runForCompany(c.companyId, 'w1')).toEqual({
      cycles: 1,
      finalStatus: 'WAITING_WINDOW',
    });
    expect(transport.requests[0]!.body).toContain('<ultNSU>000000000000041</ultNSU>');
    expect(transport.requests[0]!.body).toContain(`<CNPJ>${TEST_CNPJ}</CNPJ>`);
    expect(transport.requests[0]!.body).toContain('<cUFAutor>35</cUFAutor>');
    expect(await new SyncStateRepo(db).find(c.tenantId, c.companyId)).toMatchObject({
      status: 'WAITING_WINDOW',
      distNotBefore: plusMin(65),
      localUltNsu: 41,
      lastSuccessAt: plusMin(0),
      leaseOwner: 'w1',
      leaseUntil: new Date(plusMin(0).getTime() + 90_000),
    });
    const [req] = await db.select().from(xmSefazRequests);
    expect(req).toMatchObject({
      queryType: 'DIST_NSU',
      origin: 'SCHEDULER',
      requestNsu: 41,
      status: 'COMPLETED',
      cStat: '137',
      ultNsu: 41,
      maxNsu: 41,
      docCount: 0,
    });
  });

  it('138 with ult < max continues in the same run until ult == max (Rule 2)', async () => {
    const c = await createSyncedCompany(db, { state: leased });
    const { transport, service, eventBus } = setup();
    const published = vi.fn(async () => {});
    eventBus.subscribe('xm.document.ingested', published);
    transport.enqueue(
      distSoapBody({
        cStat: '138',
        ultNsu: 2,
        maxNsu: 4,
        docs: [1, 2].map((n) => ({
          nsu: n,
          schema: SCHEMAS.resNFe,
          xml: resNfeXml({ chNFe: accessKey(n) }),
        })),
      }),
    );
    transport.enqueue(
      distSoapBody({
        cStat: '138',
        ultNsu: 4,
        maxNsu: 4,
        docs: [3, 4].map((n) => ({
          nsu: n,
          schema: SCHEMAS.resNFe,
          xml: resNfeXml({ chNFe: accessKey(n) }),
        })),
      }),
    );
    expect(await service.runForCompany(c.companyId, 'w1')).toEqual({
      cycles: 2,
      finalStatus: 'WAITING_WINDOW',
    });
    expect(transport.requests[1]!.body).toContain('<ultNSU>000000000000002</ultNSU>');
    expect(await db.select().from(xmDocuments)).toHaveLength(4);
    expect((await new SyncStateRepo(db).find(c.tenantId, c.companyId))!.localUltNsu).toBe(4);
    expect(published).toHaveBeenCalledTimes(4);
  });

  it('PINNED: a batch with an undecodable docZip and a docZip without NSU is persisted and ultNSU advances', async () => {
    const c = await createSyncedCompany(db, { state: leased });
    const { transport, service } = setup();
    transport.enqueue(
      distSoapBody({
        cStat: '138',
        ultNsu: 3,
        maxNsu: 3,
        docs: [
          { nsu: 1, schema: SCHEMAS.resNFe, xml: resNfeXml({ chNFe: accessKey(1) }) },
          { nsu: 2, schema: SCHEMAS.resNFe, base64: 'bm90LWd6aXA=' },
          { nsu: null, schema: SCHEMAS.resEvento, xml: resEventoXml({ chNFe: accessKey(1) }) },
        ],
      }),
    );
    expect(await service.runForCompany(c.companyId, 'w1')).toEqual({
      cycles: 1,
      finalStatus: 'WAITING_WINDOW',
    });
    const docs = await db.select().from(xmDocuments);
    expect(docs.map((d) => [d.nsu, d.docType, d.decodeFailed]).sort()).toEqual(
      [
        [1, 'RES_NFE', false],
        [2, 'UNKNOWN', true],
        [null, 'RES_EVENTO', false],
      ].sort(),
    );
    expect((await new SyncStateRepo(db).find(c.tenantId, c.companyId))!.localUltNsu).toBe(3);
  });

  it(`stops after MAX_DIST_CYCLES (20) even if SEFAZ still has documents`, async () => {
    const c = await createSyncedCompany(db, { state: leased });
    const { transport, service } = setup();
    for (let i = 1; i <= 21; i++)
      transport.enqueue(distSoapBody({ cStat: '138', ultNsu: i, maxNsu: 1000, docs: [] }));
    expect(await service.runForCompany(c.companyId, 'w1')).toEqual({
      cycles: 20,
      finalStatus: 'ACTIVE',
    });
    expect(transport.requests).toHaveLength(20);
    expect((await new SyncStateRepo(db).find(c.tenantId, c.companyId))!.localUltNsu).toBe(20);
  });

  it('does nothing when the gateway rejects (no lease)', async () => {
    const c = await createSyncedCompany(db);
    const { transport, service } = setup();
    expect(await service.runForCompany(c.companyId, 'w1')).toEqual({
      cycles: 0,
      finalStatus: 'ACTIVE',
    });
    expect(transport.requests).toHaveLength(0);
  });
});
