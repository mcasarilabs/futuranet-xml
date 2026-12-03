import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createSyncedCompany } from '../../../support/factories.js';
import { distSoapBody } from '../../../support/fixtures.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { createXmHarness, seedRecovering, type XmHarness } from '../../../support/xm-harness.js';
import { consNsuResponse } from '../../../support/recovery-fixtures.js';
import { createXmlManagerJobs } from '../../../../src/modules/xml-manager/jobs/scheduler.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';
import { xmRecoveryQueue, xmSyncState } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const syncState = async (companyId: string) =>
  (await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId)))[0];

describe('gap-recovery job', () => {
  let h: XmHarness;
  beforeEach(() => {
    h = createXmHarness();
  });

  it('is registered right after lock-expiry and before dist-sync', () => {
    expect(createXmlManagerJobs(() => h.services).map((j) => j.name)).toEqual([
      'xml-manager.lock-expiry',
      'xml-manager.gap-recovery',
      'xml-manager.dist-sync',
      'xml-manager.ciencia',
      'xml-manager.cert-expiry',
    ]);
  });

  it('a worker tick recovers RECOVERING_GAPS companies, releases the lease and lets distNSU follow', async () => {
    const { companyId } = await seedRecovering(h, { localUltNsu: 5, target: 7, pending: [6, 7] });
    h.transport.enqueue(consNsuResponse('137', 'Nenhum documento localizado'));
    h.transport.enqueue(consNsuResponse('137', 'Nenhum documento localizado'));
    h.transport.enqueue(
      distSoapBody({
        cStat: '137',
        xMotivo: 'Nenhum documento localizado',
        ultNsu: 7,
        maxNsu: 7,
      }),
    );

    await h.tick('worker-1');

    expect(h.transport.requests).toHaveLength(3);
    expect(h.transport.requests[2]!.body).toContain('<ultNSU>000000000000007</ultNSU>');
    expect(await syncState(companyId)).toMatchObject({
      status: 'WAITING_WINDOW',
      localUltNsu: 7,
      leaseOwner: null,
      leaseUntil: null,
    });
  });

  it('skips a company whose lease is held by another worker', async () => {
    const { companyId } = await seedRecovering(h, { localUltNsu: 5, target: 7, pending: [6, 7] });
    await db
      .update(xmSyncState)
      .set({ leaseOwner: 'worker-2', leaseUntil: plusMin(1) })
      .where(eq(xmSyncState.companyId, companyId));

    await h.tick('worker-1');

    expect(h.transport.requests).toHaveLength(0);
    const items = await db
      .select()
      .from(xmRecoveryQueue)
      .where(eq(xmRecoveryQueue.companyId, companyId))
      .orderBy(asc(xmRecoveryQueue.nsu));
    expect(items.every((i) => i.status === 'PENDING')).toBe(true);
  });
});

describe('SyncStateRepo.claimForRecovery', () => {
  it('claims a RECOVERING_GAPS company and writes a 90 s lease', async () => {
    const c = await createSyncedCompany(db, {
      state: { status: 'RECOVERING_GAPS', recoveryTargetNsu: 9 },
    });
    expect(await new SyncStateRepo(db).claimForRecovery('w1', NOW)).toEqual({
      tenantId: c.tenantId,
      companyId: c.companyId,
    });
    expect(await new SyncStateRepo(db).find(c.tenantId, c.companyId)).toMatchObject({
      leaseOwner: 'w1',
      leaseUntil: new Date(NOW.getTime() + 90_000),
    });
  });

  it.each([
    { status: 'ACTIVE' as const },
    { status: 'WAITING_WINDOW' as const, distNotBefore: plusMin(-1) },
    { status: 'LOCKED_656' as const, lockedUntil: plusMin(-1) },
    { status: 'BACKOFF' as const, backoffUntil: plusMin(-1) },
    { status: 'PAUSED_AUDIT' as const },
    { status: 'RECOVERING_GAPS' as const, lockedUntil: plusMin(10) },
    { status: 'RECOVERING_GAPS' as const, leaseOwner: 'w2', leaseUntil: plusMin(1) },
  ])('never claims %o', async (state) => {
    await createSyncedCompany(db, { state });
    expect(await new SyncStateRepo(db).claimForRecovery('w1', NOW)).toBeNull();
  });
});
