import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  SefazHttpRequest,
  SefazTransport,
} from '../../../../src/modules/xml-manager/sefaz/transport.js';
import { closeTestDb, resetDb, testConfig, testDb } from '../../../support/db.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { FakeSefazTransport } from '../../../support/fake-sefaz-transport.js';
import { createSefazRequest, createSyncedCompany } from '../../../support/factories.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { CertificateService } from '../../../../src/shared/companies/certificate-service.js';
import { SefazGateway } from '../../../../src/modules/xml-manager/application/sefaz-gateway.js';
import { SefazRequestRepo } from '../../../../src/modules/xml-manager/infra/sefaz-request-repo.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';
import { xmSefazRequests } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await closeTestDb();
});

const makeGateway = (transport: SefazTransport, clock = new FakeClock()) => {
  const config = testConfig();
  return new SefazGateway({
    db,
    clock,
    config,
    transport,
    certificates: new CertificateService({ db, config }),
  });
};
/** Simulates a worker killed mid-call: the HTTP promise never settles. */
function hangingTransport(): SefazTransport & { requests: SefazHttpRequest[] } {
  const requests: SefazHttpRequest[] = [];
  return {
    requests,
    post: (req) => {
      requests.push(req);
      return new Promise<never>(() => {});
    },
  };
}
const lookup = (c: { tenantId: string; companyId: string }) => ({
  tenantId: c.tenantId,
  companyId: c.companyId,
  queryType: 'CONS_NSU' as const,
  origin: 'MANUAL' as const,
  service: 'DIST' as const,
  requestNsu: 5,
  body: '<soap/>',
});

describe('SefazGateway under concurrency and crashes', () => {
  it('two parallel dispatches for the same CNPJ with one quota slot left → exactly one HTTP call', async () => {
    // Widen the race window: pause each reservation between "count the quota" and "insert the
    // row". Without the FOR UPDATE row lock both would read 17 and both would insert (2 HTTP
    // calls); with it, the second reservation waits for the first to commit. This is a
    // concurrency probe on a real DB, not time logic (the domain still uses FakeClock).
    const original = SefazRequestRepo.prototype.listPointQueryStarts;
    vi.spyOn(SefazRequestRepo.prototype, 'listPointQueryStarts').mockImplementation(async function (
      this: SefazRequestRepo,
      ...args
    ) {
      const result = await original.apply(this, args);
      await new Promise((resolve) => setTimeout(resolve, 100));
      return result;
    });
    const c = await createSyncedCompany(db);
    for (let i = 0; i < 17; i++) {
      await createSefazRequest(db, c, { queryType: 'CONS_NSU', startedAt: plusMin(-30) });
    }
    const t = new FakeSefazTransport();
    t.enqueue('<ok/>');
    t.enqueue('<ok/>');
    const results = await Promise.all([
      makeGateway(t).dispatch(lookup(c)),
      makeGateway(t).dispatch(lookup(c)),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({
      ok: false,
      rejection: { reason: 'QUOTA_EXCEEDED', used: 18, limit: 18, retryAt: plusMin(30) },
    });
    expect(t.requests).toHaveLength(1);
    expect(await db.select().from(xmSefazRequests)).toHaveLength(18);
  });

  it('PINNED: an IN_FLIGHT row of a crashed call still counts toward the quota', async () => {
    const c = await createSyncedCompany(db);
    for (let i = 0; i < 17; i++) {
      await createSefazRequest(db, c, { queryType: 'CONS_NSU', startedAt: plusMin(-30) });
    }
    const hanging = hangingTransport();
    void makeGateway(hanging).dispatch(lookup(c));
    await vi.waitFor(() => expect(hanging.requests).toHaveLength(1));

    const t = new FakeSefazTransport();
    expect(await makeGateway(t).dispatch(lookup(c))).toEqual({
      ok: false,
      rejection: { reason: 'QUOTA_EXCEEDED', used: 18, limit: 18, retryAt: plusMin(30) },
    });
    expect(t.requests).toHaveLength(0);
    const statuses = (await db.select().from(xmSefazRequests)).map((r) => r.status);
    expect(statuses.filter((s) => s === 'IN_FLIGHT')).toHaveLength(1);
  });

  it('PINNED: a crashed distNSU holder blocks other workers until its lease expires, never two concurrent distNSU', async () => {
    const c = await createSyncedCompany(db);
    const clock = new FakeClock();
    const repo = new SyncStateRepo(db);
    expect(await repo.claimForDist('worker-a', NOW)).not.toBeNull();
    const hanging = hangingTransport();
    void makeGateway(hanging, clock).dispatch({
      tenantId: c.tenantId,
      companyId: c.companyId,
      queryType: 'DIST_NSU',
      origin: 'SCHEDULER',
      workerId: 'worker-a',
      requestNsu: 0,
      service: 'DIST',
      body: '<soap/>',
    });
    await vi.waitFor(() => expect(hanging.requests).toHaveLength(1));

    const t = new FakeSefazTransport();
    t.enqueue('<ok/>');
    const gwB = makeGateway(t, clock);
    const distB = {
      tenantId: c.tenantId,
      companyId: c.companyId,
      queryType: 'DIST_NSU' as const,
      origin: 'SCHEDULER' as const,
      workerId: 'worker-b',
      requestNsu: 0,
      service: 'DIST' as const,
      body: '<soap/>',
    };
    expect(await repo.claimForDist('worker-b', NOW)).toBeNull();
    expect(await gwB.dispatch(distB)).toEqual({
      ok: false,
      rejection: { reason: 'LEASE_NOT_HELD' },
    });
    expect(t.requests).toHaveLength(0);

    clock.advanceMs(90_000);
    expect(await repo.claimForDist('worker-b', clock.now())).toEqual({
      tenantId: c.tenantId,
      companyId: c.companyId,
    });
    expect((await gwB.dispatch(distB)).ok).toBe(true);
    expect(t.requests).toHaveLength(1);
  });
});
