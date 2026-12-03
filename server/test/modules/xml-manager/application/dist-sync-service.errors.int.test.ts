import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { asc } from 'drizzle-orm';
import { notifications } from '../../../../src/shared/db/tables/notifications.js';
import { closeTestDb, resetDb, testConfig, testDb } from '../../../support/db.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { FakeSefazTransport } from '../../../support/fake-sefaz-transport.js';
import { createDocument, createSyncedCompany } from '../../../support/factories.js';
import { distSoapBody } from '../../../support/fixtures.js';
import { plusMin } from '../../../support/sync-state.js';
import { CertificateService } from '../../../../src/shared/companies/certificate-service.js';
import { EventBus } from '../../../../src/shared/events/event-bus.js';
import { DistSyncService } from '../../../../src/modules/xml-manager/application/dist-sync-service.js';
import { IngestionService } from '../../../../src/modules/xml-manager/application/ingestion-service.js';
import { SefazGateway } from '../../../../src/modules/xml-manager/application/sefaz-gateway.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';
import {
  xmRecoveryQueue,
  xmSefazRequests,
} from '../../../../src/modules/xml-manager/infra/tables.js';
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

describe('DistSyncService error paths', () => {
  it('656 locks, enqueues the gap (skipping stored NSUs) and stops', async () => {
    const c = await createSyncedCompany(db, { state: { localUltNsu: 4, ...leased } });
    await createDocument(db, c, { nsu: 7 });
    const { transport, service } = setup();
    transport.enqueue(
      distSoapBody({ cStat: '656', xMotivo: 'Rejeicao: Consumo Indevido', ultNsu: 10, maxNsu: 12 }),
    );
    transport.enqueue(distSoapBody({ cStat: '137', ultNsu: 12, maxNsu: 12 }));
    expect(await service.runForCompany(c.companyId, 'w1')).toEqual({
      cycles: 1,
      finalStatus: 'LOCKED_656',
    });
    expect(transport.requests).toHaveLength(1);
    expect(await new SyncStateRepo(db).find(c.tenantId, c.companyId)).toMatchObject({
      lockedUntil: plusMin(65),
      recoveryTargetNsu: 10,
      localUltNsu: 4,
    });
    expect(
      (await db.select().from(xmRecoveryQueue).orderBy(asc(xmRecoveryQueue.nsu))).map((r) => r.nsu),
    ).toEqual([5, 6, 8, 9, 10]);
  });

  it('108 backs off 5 minutes', async () => {
    const c = await createSyncedCompany(db, { state: leased });
    const { transport, service } = setup();
    transport.enqueue(
      distSoapBody({ cStat: '108', xMotivo: 'Servico Paralisado Momentaneamente' }),
    );
    expect(await service.runForCompany(c.companyId, 'w1')).toEqual({
      cycles: 1,
      finalStatus: 'BACKOFF',
    });
    expect(await new SyncStateRepo(db).find(c.tenantId, c.companyId)).toMatchObject({
      backoffUntil: plusMin(5),
      backoffAttempts: 1,
      resumeStatus: 'ACTIVE',
    });
  });

  it('the third consecutive 109 writes the SEFAZ_UNAVAILABLE notification', async () => {
    const c = await createSyncedCompany(db, { state: { backoffAttempts: 2, ...leased } });
    const { transport, service } = setup();
    transport.enqueue(distSoapBody({ cStat: '109', xMotivo: 'Servico Paralisado sem Previsao' }));
    await service.runForCompany(c.companyId, 'w1');
    expect((await db.select().from(notifications)).map((n) => n.kind)).toEqual([
      'SEFAZ_UNAVAILABLE',
    ]);
  });

  it('a transport error backs off and leaves the request row as TRANSPORT_ERROR', async () => {
    const c = await createSyncedCompany(db, { state: leased });
    const { transport, service } = setup();
    transport.enqueueError('socket hang up');
    expect(await service.runForCompany(c.companyId, 'w1')).toEqual({
      cycles: 1,
      finalStatus: 'BACKOFF',
    });
    expect((await db.select().from(xmSefazRequests))[0]).toMatchObject({
      status: 'TRANSPORT_ERROR',
      errorMessage: 'socket hang up',
    });
  });

  it('an unparseable body is recorded as an error and backs off', async () => {
    const c = await createSyncedCompany(db, { state: leased });
    const { transport, service, logger } = setup();
    const errorSpy = vi.spyOn(logger, 'error');
    transport.enqueue('<html>502 Bad Gateway</html>');
    expect((await service.runForCompany(c.companyId, 'w1')).finalStatus).toBe('BACKOFF');
    expect((await db.select().from(xmSefazRequests))[0]!.status).toBe('TRANSPORT_ERROR');
    expect(errorSpy).toHaveBeenCalled();
  });

  it('593 pauses with a pt-BR notification', async () => {
    const c = await createSyncedCompany(db, { state: leased });
    const { transport, service } = setup();
    transport.enqueue(
      distSoapBody({
        cStat: '593',
        xMotivo: 'Rejeicao: CNPJ-Base consultado difere do CNPJ-Base do Certificado Digital',
      }),
    );
    expect((await service.runForCompany(c.companyId, 'w1')).finalStatus).toBe('PAUSED_AUTH');
    expect((await db.select().from(notifications))[0]!.messagePt).toBe(
      'Sincronização pausada: a SEFAZ recusou o certificado digital (cStat 593). Verifique o certificado e clique em "Retomar".',
    );
  });

  it('an unknown cStat backs off and logs at error', async () => {
    const c = await createSyncedCompany(db, { state: leased });
    const { transport, service, logger } = setup();
    const errorSpy = vi.spyOn(logger, 'error');
    transport.enqueue(distSoapBody({ cStat: '999', xMotivo: 'Novo codigo' }));
    expect((await service.runForCompany(c.companyId, 'w1')).finalStatus).toBe('BACKOFF');
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({ cStat: '999' }),
      expect.any(String),
    );
  });

  it('a locked company is never called', async () => {
    const c = await createSyncedCompany(db, {
      state: { status: 'LOCKED_656', lockedUntil: plusMin(30), ...leased },
    });
    const { transport, service } = setup();
    expect(await service.runForCompany(c.companyId, 'w1')).toEqual({
      cycles: 0,
      finalStatus: 'LOCKED_656',
    });
    expect(transport.requests).toHaveLength(0);
  });
});
