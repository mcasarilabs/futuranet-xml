import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestDb, resetDb, testConfig, testDb } from '../../../support/db.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { FakeSefazTransport } from '../../../support/fake-sefaz-transport.js';
import { createSyncedCompany } from '../../../support/factories.js';
import { accessKey, retEnvEventoSoap } from '../../../support/nfe-docs.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { CertificateService } from '../../../../src/shared/companies/certificate-service.js';
import { CienciaService } from '../../../../src/modules/xml-manager/application/ciencia-service.js';
import { SefazGateway } from '../../../../src/modules/xml-manager/application/sefaz-gateway.js';
import { ManifestationRepo } from '../../../../src/modules/xml-manager/infra/manifestation-repo.js';
import { xmManifestations } from '../../../../src/modules/xml-manager/infra/tables.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';
import { notifications } from '../../../../src/shared/db/tables/notifications.js';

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
  const certificates = new CertificateService({ db, config });
  const gateway = new SefazGateway({ db, clock, config, transport, certificates });
  return {
    transport,
    clock,
    service: new CienciaService({
      db,
      clock,
      config,
      gateway,
      certificates,
      logger: pino({ level: 'silent' }),
    }),
  };
}
async function pending(c: { tenantId: string; companyId: string }, n: number) {
  const repo = new ManifestationRepo(db);
  for (let i = 1; i <= n; i++)
    await repo.enqueue(c.tenantId, {
      companyId: c.companyId,
      chNfe: accessKey(i),
      documentId: null,
      now: new Date(NOW.getTime() - (100 - i) * 1000),
    });
}
describe('CienciaService results', () => {
  it('maps each event: 135 REGISTERED, 573 DUPLICATE, other REJECTED with xMotivo', async () => {
    const c = await createSyncedCompany(db);
    await pending(c, 3);
    const { transport, service } = setup();
    transport.enqueue(
      retEnvEventoSoap({
        events: [
          {
            chNFe: accessKey(1),
            cStat: '135',
            xMotivo: 'Evento registrado',
            nProt: '135260000000001',
          },
          { chNFe: accessKey(2), cStat: '573', xMotivo: 'Rejeicao: Duplicidade de evento' },
          { chNFe: accessKey(3), cStat: '494', xMotivo: 'Rejeicao: Chave de Acesso inexistente' },
        ],
      }),
    );
    await service.sendPendingForCompany(c.companyId);
    const byKey = new Map((await db.select().from(xmManifestations)).map((r) => [r.chNfe, r]));
    expect(byKey.get(accessKey(1))).toMatchObject({
      status: 'REGISTERED',
      protocol: '135260000000001',
    });
    expect(byKey.get(accessKey(2))).toMatchObject({ status: 'DUPLICATE', cStat: '573' });
    expect(byKey.get(accessKey(3))).toMatchObject({
      status: 'REJECTED',
      cStat: '494',
      xMotivo: 'Rejeicao: Chave de Acesso inexistente',
    });
  });

  it('retries an event missing from the response', async () => {
    const c = await createSyncedCompany(db);
    await pending(c, 2);
    const { transport, service } = setup();
    transport.enqueue(
      retEnvEventoSoap({
        events: [{ chNFe: accessKey(1), cStat: '135', xMotivo: 'ok', nProt: '1' }],
      }),
    );
    await service.sendPendingForCompany(c.companyId);
    const missing = (await db.select().from(xmManifestations)).find(
      (r) => r.chNfe === accessKey(2),
    )!;
    expect(missing).toMatchObject({ status: 'PENDING', attempts: 1, nextAttemptAt: plusMin(5) });
  });

  it('lot-level 108 retries every event with backoff', async () => {
    const c = await createSyncedCompany(db);
    await pending(c, 2);
    const { transport, service } = setup();
    transport.enqueue(
      retEnvEventoSoap({
        lotCStat: '108',
        lotXMotivo: 'Servico Paralisado Momentaneamente',
        events: [],
      }),
    );
    await service.sendPendingForCompany(c.companyId);
    const rows = await db.select().from(xmManifestations);
    expect(rows.map((r) => [r.status, r.attempts, r.nextAttemptAt.getTime()])).toEqual([
      ['PENDING', 1, plusMin(5).getTime()],
      ['PENDING', 1, plusMin(5).getTime()],
    ]);
    expect((await new SyncStateRepo(db).find(c.tenantId, c.companyId))!.status).toBe('ACTIVE');
  });

  it('a transport error on the 10th attempt marks FAILED', async () => {
    const c = await createSyncedCompany(db);
    await pending(c, 1);
    await db.update(xmManifestations).set({ attempts: 9 });
    const { transport, service } = setup();
    transport.enqueueError('ECONNRESET');
    await service.sendPendingForCompany(c.companyId);
    expect((await db.select().from(xmManifestations))[0]).toMatchObject({
      status: 'FAILED',
      attempts: 10,
    });
  });

  it('lot-level 656 locks the company and reschedules to the lock end without counting an attempt', async () => {
    const c = await createSyncedCompany(db);
    await pending(c, 2);
    const { transport, service } = setup();
    transport.enqueue(
      retEnvEventoSoap({
        lotCStat: '656',
        lotXMotivo: 'Rejeicao: Consumo Indevido',
        events: [],
      }),
    );
    await service.sendPendingForCompany(c.companyId);
    expect(await new SyncStateRepo(db).find(c.tenantId, c.companyId)).toMatchObject({
      status: 'LOCKED_656',
      lockedUntil: plusMin(65),
    });
    const rows = await db.select().from(xmManifestations);
    expect(
      rows.every(
        (r) =>
          r.status === 'PENDING' &&
          r.attempts === 0 &&
          r.nextAttemptAt.getTime() === plusMin(65).getTime(),
      ),
    ).toBe(true);
  });

  it('lot-level 593 pauses the company and keeps the events PENDING', async () => {
    const c = await createSyncedCompany(db);
    await pending(c, 1);
    const { transport, service } = setup();
    transport.enqueue(
      retEnvEventoSoap({
        lotCStat: '593',
        lotXMotivo: 'Rejeicao: CNPJ-Base difere',
        events: [],
      }),
    );
    await service.sendPendingForCompany(c.companyId);
    expect((await new SyncStateRepo(db).find(c.tenantId, c.companyId))!.status).toBe('PAUSED_AUTH');
    expect((await db.select().from(xmManifestations))[0]).toMatchObject({
      status: 'PENDING',
      attempts: 0,
    });
    expect((await db.select().from(notifications)).map((n) => n.kind)).toEqual([
      'SYNC_PAUSED_AUTH',
    ]);
  });

  it('an unknown lot-level code rejects the events (no blind retry)', async () => {
    const c = await createSyncedCompany(db);
    await pending(c, 1);
    const { transport, service } = setup();
    transport.enqueue(
      retEnvEventoSoap({
        lotCStat: '215',
        lotXMotivo: 'Rejeicao: Falha no schema XML',
        events: [],
      }),
    );
    await service.sendPendingForCompany(c.companyId);
    expect((await db.select().from(xmManifestations))[0]).toMatchObject({
      status: 'REJECTED',
      cStat: '215',
      xMotivo: 'Rejeicao: Falha no schema XML',
    });
  });
});
