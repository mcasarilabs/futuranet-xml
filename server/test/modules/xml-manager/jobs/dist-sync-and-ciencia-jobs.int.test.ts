import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestDb, resetDb, testDb, testDeps } from '../../../support/db.js';
import { FakeSefazTransport } from '../../../support/fake-sefaz-transport.js';
import { createSyncedCompany } from '../../../support/factories.js';
import { distSoapBody } from '../../../support/fixtures.js';
import { accessKey, retEnvEventoSoap } from '../../../support/nfe-docs.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { buildXmlManagerServices } from '../../../../src/modules/xml-manager/application/services.js';
import { createCienciaJob } from '../../../../src/modules/xml-manager/jobs/ciencia-job.js';
import { createDistSyncJob } from '../../../../src/modules/xml-manager/jobs/dist-sync-job.js';
import { ManifestationRepo } from '../../../../src/modules/xml-manager/infra/manifestation-repo.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';
import { xmManifestations } from '../../../../src/modules/xml-manager/infra/tables.js';
import { FsXmlStorage } from '../../../../src/modules/xml-manager/infra/xml-storage.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

function harness() {
  const deps = testDeps();
  const transport = new FakeSefazTransport();
  const services = buildXmlManagerServices(deps, {
    transport,
    storage: new FsXmlStorage(mkdtempSync(join(tmpdir(), 'gx-jobs-'))),
  });
  return { deps, transport, servicesFor: () => services };
}

describe('dist-sync job', () => {
  it('claims each eligible company once, syncs it and releases the lease', async () => {
    const a = await createSyncedCompany(db);
    const b = await createSyncedCompany(db, { company: { cnpj: '11222333000181' } });
    await createSyncedCompany(db, {
      company: { cnpj: '22333444000172' },
      state: { leaseOwner: 'other-worker', leaseUntil: plusMin(1) },
    });
    const { deps, transport, servicesFor } = harness();
    transport.enqueue(distSoapBody({ cStat: '137', ultNsu: 0, maxNsu: 0 }));
    transport.enqueue(distSoapBody({ cStat: '137', ultNsu: 0, maxNsu: 0 }));
    await createDistSyncJob(servicesFor).run(deps, 'w1');
    expect(transport.requests).toHaveLength(2);
    const repo = new SyncStateRepo(db);
    for (const c of [a, b])
      expect(await repo.find(c.tenantId, c.companyId)).toMatchObject({
        status: 'WAITING_WINDOW',
        leaseOwner: null,
        leaseUntil: null,
      });
  });

  it('releases the lease even when the sync throws', async () => {
    const a = await createSyncedCompany(db);
    const { deps, servicesFor } = harness(); // nothing queued: FakeSefazTransport throws a plain Error
    await createDistSyncJob(servicesFor).run(deps, 'w1');
    expect((await new SyncStateRepo(db).find(a.tenantId, a.companyId))!.leaseOwner).toBeNull();
  });
});

describe('ciencia job', () => {
  it('sends due lots only for companies that may call SEFAZ', async () => {
    const ok = await createSyncedCompany(db);
    const locked = await createSyncedCompany(db, {
      company: { cnpj: '11222333000181' },
      state: { status: 'LOCKED_656', lockedUntil: plusMin(30) },
    });
    const repo = new ManifestationRepo(db);
    for (const c of [ok, locked])
      await repo.enqueue(c.tenantId, {
        companyId: c.companyId,
        chNfe: accessKey(1),
        documentId: null,
        now: NOW,
      });
    const { deps, transport, servicesFor } = harness();
    transport.enqueue(
      retEnvEventoSoap({
        events: [{ chNFe: accessKey(1), cStat: '135', xMotivo: 'ok', nProt: '135260000000009' }],
      }),
    );
    await createCienciaJob(servicesFor).run(deps, 'w1');
    expect(transport.requests).toHaveLength(1);
    const statuses = (await db.select().from(xmManifestations)).map((m) => [m.companyId, m.status]);
    expect(statuses).toEqual(
      expect.arrayContaining([
        [ok.companyId, 'REGISTERED'],
        [locked.companyId, 'PENDING'],
      ]),
    );
  });
});
