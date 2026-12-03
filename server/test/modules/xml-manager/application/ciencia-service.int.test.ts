import pino from 'pino';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { asc } from 'drizzle-orm';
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
import {
  xmManifestations,
  xmSefazRequests,
} from '../../../../src/modules/xml-manager/infra/tables.js';
import { EVENT_SOAP_ACTION } from '../../../../src/modules/xml-manager/sefaz/soap.js';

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
const count = (s: string, sub: string) => s.split(sub).length - 1;

describe('CienciaService.sendPendingForCompany', () => {
  it('sends one signed lot and registers each event', async () => {
    const c = await createSyncedCompany(db);
    await pending(c, 3);
    const { transport, service } = setup();
    transport.enqueue(
      retEnvEventoSoap({
        events: [1, 2, 3].map((i) => ({
          chNFe: accessKey(i),
          cStat: '135',
          xMotivo: 'Evento registrado e vinculado a NF-e',
          nProt: `13526000000000${i}`,
        })),
      }),
    );
    expect(await service.sendPendingForCompany(c.companyId)).toEqual({ sent: 3 });
    const req = transport.requests[0]!;
    expect([req.url, req.soapAction]).toEqual([testConfig().sefazUrls.eventHom, EVENT_SOAP_ACTION]);
    expect(count(req.body, '<descEvento>Ciencia da Operacao</descEvento>')).toBe(3);
    expect(count(req.body, '<Signature xmlns=')).toBe(3);
    expect(req.body).toContain(`Id="ID210210${accessKey(1)}01"`);
    expect(req.body).toContain('<dhEvento>2026-11-27T09:00:00-03:00</dhEvento>');
    const rows = await db.select().from(xmManifestations).orderBy(asc(xmManifestations.chNfe));
    expect(rows.map((r) => [r.status, r.cStat, r.protocol])).toEqual(
      [1, 2, 3].map((i) => ['REGISTERED', '135', `13526000000000${i}`]).sort(),
    );
    expect((await db.select().from(xmSefazRequests))[0]).toMatchObject({
      service: 'RECEPCAO_EVENTO',
      queryType: 'EVENT_CIENCIA',
      origin: 'CIENCIA',
      status: 'COMPLETED',
      cStat: '128',
      docCount: 3,
    });
  });

  it('sends at most 20 events per lot, oldest first', async () => {
    const c = await createSyncedCompany(db);
    await pending(c, 25);
    const { transport, service } = setup();
    transport.enqueue(
      retEnvEventoSoap({
        events: Array.from({ length: 20 }, (_, i) => ({
          chNFe: accessKey(i + 1),
          cStat: '135',
          xMotivo: 'ok',
          nProt: '1',
        })),
      }),
    );
    expect(await service.sendPendingForCompany(c.companyId)).toEqual({ sent: 20 });
    expect(count(transport.requests[0]!.body, '<infEvento')).toBe(20);
    expect(transport.requests[0]!.body).not.toContain(accessKey(21));
  });

  it('does nothing when no manifestation is due', async () => {
    const c = await createSyncedCompany(db);
    const { transport, service } = setup();
    expect(await service.sendPendingForCompany(c.companyId)).toEqual({ sent: 0 });
    expect(transport.requests).toHaveLength(0);
  });

  it('a locked company sends nothing and reschedules to the lock end', async () => {
    const c = await createSyncedCompany(db, {
      state: { status: 'LOCKED_656', lockedUntil: plusMin(40) },
    });
    await pending(c, 2);
    const { transport, service } = setup();
    expect(await service.sendPendingForCompany(c.companyId)).toEqual({ sent: 0 });
    expect(transport.requests).toHaveLength(0);
    const rows = await db.select().from(xmManifestations);
    expect(
      rows.every(
        (r) =>
          r.status === 'PENDING' &&
          r.attempts === 0 &&
          r.nextAttemptAt.getTime() === plusMin(40).getTime(),
      ),
    ).toBe(true);
  });
});
