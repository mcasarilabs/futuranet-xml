import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type {
  SefazHttpRequest,
  SefazTransport,
} from '../../../../src/modules/xml-manager/sefaz/transport.js';
import { DIST_SOAP_ACTION } from '../../../../src/modules/xml-manager/sefaz/soap.js';
import { closeTestDb, resetDb, testConfig, testDb } from '../../../support/db.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { FakeSefazTransport } from '../../../support/fake-sefaz-transport.js';
import { createSefazRequest, createSyncedCompany } from '../../../support/factories.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { CertificateService } from '../../../../src/shared/companies/certificate-service.js';
import { SefazGateway } from '../../../../src/modules/xml-manager/application/sefaz-gateway.js';
import { xmSefazRequests } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const makeGateway = (transport: SefazTransport) => {
  const config = testConfig();
  return new SefazGateway({
    db,
    clock: new FakeClock(),
    config,
    transport,
    certificates: new CertificateService({ db, config }),
  });
};
const lookup = (
  c: { tenantId: string; companyId: string },
  origin: 'MANUAL' | 'RECOVERY' = 'MANUAL',
) => ({
  tenantId: c.tenantId,
  companyId: c.companyId,
  queryType: 'CONS_CH_NFE' as const,
  origin,
  service: 'DIST' as const,
  chNFe: '35261112345678000195550010000000011000000014',
  body: '<soap/>',
});
async function seed(
  c: { tenantId: string; companyId: string },
  n: number,
  startedAt = plusMin(-30),
) {
  for (let i = 0; i < n; i++) {
    await createSefazRequest(db, c, {
      queryType: i % 2 ? 'CONS_NSU' : 'CONS_CH_NFE',
      startedAt: new Date(startedAt.getTime() + i * 1000),
    });
  }
}

describe('SefazGateway quota (Rule 4)', () => {
  it('allows the 18th point query of the rolling hour and rejects the 19th', async () => {
    const c = await createSyncedCompany(db);
    await seed(c, 17);
    const t = new FakeSefazTransport();
    t.enqueue('<ok/>');
    expect((await makeGateway(t).dispatch(lookup(c))).ok).toBe(true);
    expect(await makeGateway(t).dispatch(lookup(c))).toEqual({
      ok: false,
      rejection: { reason: 'QUOTA_EXCEEDED', used: 18, limit: 18, retryAt: plusMin(30) },
    });
    expect(t.requests).toHaveLength(1);
  });

  it('forgets queries older than 60 minutes', async () => {
    const c = await createSyncedCompany(db);
    await seed(c, 18, plusMin(-61));
    const t = new FakeSefazTransport();
    t.enqueue('<ok/>');
    expect((await makeGateway(t).dispatch(lookup(c))).ok).toBe(true);
  });

  it('counts transport-error rows (the call may have reached SEFAZ)', async () => {
    const c = await createSyncedCompany(db);
    for (let i = 0; i < 18; i++) {
      await createSefazRequest(db, c, {
        queryType: 'CONS_NSU',
        status: 'TRANSPORT_ERROR',
        startedAt: plusMin(-10),
      });
    }
    expect((await makeGateway(new FakeSefazTransport()).dispatch(lookup(c))).ok).toBe(false);
  });

  it('caps RECOVERY at 15, leaving 3 slots for manual lookups', async () => {
    const c = await createSyncedCompany(db);
    await seed(c, 15);
    const t = new FakeSefazTransport();
    t.enqueue('<ok/>');
    expect(await makeGateway(t).dispatch(lookup(c, 'RECOVERY'))).toMatchObject({
      ok: false,
      rejection: { reason: 'QUOTA_EXCEEDED', used: 15, limit: 15 },
    });
    expect((await makeGateway(t).dispatch(lookup(c, 'MANUAL'))).ok).toBe(true);
  });

  it('does not apply the point quota to distNSU or ciência', async () => {
    const c = await createSyncedCompany(db, {
      state: { leaseOwner: 'w1', leaseUntil: plusMin(1) },
    });
    await seed(c, 18);
    const t = new FakeSefazTransport();
    t.enqueue('<ok/>');
    t.enqueue('<ok/>');
    const gw = makeGateway(t);
    expect(
      (
        await gw.dispatch({
          tenantId: c.tenantId,
          companyId: c.companyId,
          queryType: 'DIST_NSU',
          origin: 'SCHEDULER',
          workerId: 'w1',
          requestNsu: 0,
          service: 'DIST',
          body: '<soap/>',
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await gw.dispatch({
          tenantId: c.tenantId,
          companyId: c.companyId,
          queryType: 'EVENT_CIENCIA',
          origin: 'CIENCIA',
          service: 'EVENT',
          body: '<soap/>',
        })
      ).ok,
    ).toBe(true);
  });
});

describe('SefazGateway reservation and recording', () => {
  it('commits the IN_FLIGHT row before the HTTP call and sends the right request', async () => {
    const c = await createSyncedCompany(db);
    const seen: string[] = [];
    let request: SefazHttpRequest | undefined;
    const spy: SefazTransport = {
      async post(req) {
        request = req;
        const rows = await db.select().from(xmSefazRequests); // other pool connection: sees only committed data
        seen.push(...rows.map((r) => r.status));
        return { status: 200, body: '<ok/>', latencyMs: 7 };
      },
    };
    const out = await makeGateway(spy).dispatch(lookup(c));
    expect(seen).toEqual(['IN_FLIGHT']);
    expect(request).toMatchObject({
      url: testConfig().sefazUrls.distHom,
      soapAction: DIST_SOAP_ACTION,
      body: '<soap/>',
      timeoutMs: 60_000,
    });
    expect(request!.certificate.fingerprint).toBe(c.certificateFingerprint);
    const [row] = await db.select().from(xmSefazRequests);
    expect(row).toMatchObject({
      id: (out as { requestId: string }).requestId,
      tenantId: c.tenantId,
      service: 'DIST_DFE',
      queryType: 'CONS_CH_NFE',
      origin: 'MANUAL',
      chNfe: '35261112345678000195550010000000011000000014',
      status: 'IN_FLIGHT',
      startedAt: NOW,
      latencyMs: 7,
    });
  });

  it('finishes the row as TRANSPORT_ERROR and returns transportError', async () => {
    const c = await createSyncedCompany(db);
    const t = new FakeSefazTransport();
    t.enqueueError('ETIMEDOUT');
    const out = await makeGateway(t).dispatch(lookup(c));
    expect(out).toEqual({ ok: true, requestId: expect.any(String), transportError: 'ETIMEDOUT' });
    const [row] = await db.select().from(xmSefazRequests);
    expect(row).toMatchObject({
      status: 'TRANSPORT_ERROR',
      errorMessage: 'ETIMEDOUT',
      finishedAt: NOW,
    });
  });

  it('recordResult completes the row', async () => {
    const c = await createSyncedCompany(db);
    const t = new FakeSefazTransport();
    t.enqueue('<ok/>');
    const gw = makeGateway(t);
    const out = await gw.dispatch(lookup(c));
    const requestId = (out as { requestId: string }).requestId;
    await gw.recordResult(requestId, {
      cStat: '138',
      xMotivo: 'Documento localizado',
      ultNsu: 9,
      maxNsu: 9,
      docCount: 1,
    });
    const [row] = await db.select().from(xmSefazRequests).where(eq(xmSefazRequests.id, requestId));
    expect(row).toMatchObject({
      status: 'COMPLETED',
      cStat: '138',
      ultNsu: 9,
      maxNsu: 9,
      docCount: 1,
      finishedAt: NOW,
      errorMessage: null,
    });
  });

  it('recordResult with an error marks TRANSPORT_ERROR', async () => {
    const c = await createSyncedCompany(db);
    const t = new FakeSefazTransport();
    t.enqueue('garbage');
    const gw = makeGateway(t);
    const { requestId } = (await gw.dispatch(lookup(c))) as { requestId: string };
    await gw.recordResult(requestId, {
      cStat: null,
      xMotivo: null,
      ultNsu: null,
      maxNsu: null,
      docCount: null,
      error: 'unparseable response',
    });
    const [row] = await db.select().from(xmSefazRequests);
    expect(row).toMatchObject({ status: 'TRANSPORT_ERROR', errorMessage: 'unparseable response' });
  });
});
