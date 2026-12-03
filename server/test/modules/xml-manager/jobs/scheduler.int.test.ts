import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeTestDb, resetDb, testDb, testDeps } from '../../../support/db.js';
import { FakeSefazTransport } from '../../../support/fake-sefaz-transport.js';
import { createCompany, createTenant } from '../../../support/factories.js';
import { distSoapBody } from '../../../support/fixtures.js';
import { SCHEMAS, accessKey, resNfeXml, retEnvEventoSoap } from '../../../support/nfe-docs.js';
import { plusMin } from '../../../support/sync-state.js';
import { xmlManagerModule } from '../../../../src/modules/xml-manager/index.js';
import { buildXmlManagerServices } from '../../../../src/modules/xml-manager/application/services.js';
import {
  createXmlManagerJobs,
  runWorkerTick,
} from '../../../../src/modules/xml-manager/jobs/scheduler.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';
import { xmDocuments, xmManifestations } from '../../../../src/modules/xml-manager/infra/tables.js';
import { FsXmlStorage } from '../../../../src/modules/xml-manager/infra/xml-storage.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

describe('runWorkerTick', () => {
  it('takes a brand-new company from no sync state to WAITING_WINDOW with documents and ciência sent', async () => {
    const t = await createTenant(db);
    const company = await createCompany(db, t.id, { initialUltNsu: 100 });
    const deps = testDeps();
    const transport = new FakeSefazTransport();
    const services = buildXmlManagerServices(deps, {
      transport,
      storage: new FsXmlStorage(mkdtempSync(join(tmpdir(), 'gx-tick-'))),
    });
    transport.enqueue(
      distSoapBody({
        cStat: '138',
        ultNsu: 101,
        maxNsu: 101,
        docs: [{ nsu: 101, schema: SCHEMAS.resNFe, xml: resNfeXml({ chNFe: accessKey(1) }) }],
      }),
    );
    transport.enqueue(
      retEnvEventoSoap({
        events: [
          {
            chNFe: accessKey(1),
            cStat: '135',
            xMotivo: 'Evento registrado',
            nProt: '135260000000077',
          },
        ],
      }),
    );

    await runWorkerTick(
      deps,
      'w1',
      createXmlManagerJobs(() => services),
    );

    expect(transport.requests[0]!.body).toContain('<ultNSU>000000000000100</ultNSU>');
    expect(await new SyncStateRepo(db).find(t.id, company.id)).toMatchObject({
      status: 'WAITING_WINDOW',
      localUltNsu: 101,
      distNotBefore: plusMin(65),
      leaseOwner: null,
    });
    expect(await db.select().from(xmDocuments)).toHaveLength(1);
    expect((await db.select().from(xmManifestations))[0]).toMatchObject({
      status: 'REGISTERED',
      protocol: '135260000000077',
    });
  });

  it('keeps running later jobs when one job throws', async () => {
    const deps = testDeps();
    const errorSpy = vi.spyOn(deps.logger, 'error');
    const ran: string[] = [];
    await runWorkerTick(deps, 'w1', [
      {
        name: 'boom',
        run: async () => {
          throw new Error('job exploded');
        },
      },
      {
        name: 'after',
        run: async () => {
          ran.push('after');
        },
      },
    ]);
    expect(ran).toEqual(['after']);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ job: 'boom' }),
      expect.any(String),
    );
  });

  it('is exposed to the platform as a single module job', () => {
    expect(xmlManagerModule.jobs.map((j) => j.name)).toEqual(['xml-manager.tick']);
  });
});
