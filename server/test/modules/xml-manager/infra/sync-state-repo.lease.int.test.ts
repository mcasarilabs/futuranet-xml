import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createSyncedCompany } from '../../../support/factories.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';
import { xmSyncState } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
const repo = () => new SyncStateRepo(db);
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const at = (ms: number) => new Date(NOW.getTime() + ms);

describe('SyncStateRepo dist lease', () => {
  it('claims an ACTIVE company and writes a 90 s lease', async () => {
    const c = await createSyncedCompany(db);
    expect(await repo().claimForDist('w1', NOW)).toEqual({
      tenantId: c.tenantId,
      companyId: c.companyId,
    });
    const [row] = await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, c.companyId));
    expect([row!.leaseOwner, row!.leaseUntil]).toEqual(['w1', at(90_000)]);
  });

  it('PINNED: a live lease cannot be claimed, a stale lease (worker crashed) can', async () => {
    const c = await createSyncedCompany(db, {
      state: { leaseOwner: 'crashed-worker', leaseUntil: at(30_000) },
    });
    expect(await repo().claimForDist('w2', NOW)).toBeNull();
    expect(await repo().claimForDist('w2', at(30_000))).toEqual({
      tenantId: c.tenantId,
      companyId: c.companyId,
    });
    const [row] = await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, c.companyId));
    expect([row!.leaseOwner, row!.leaseUntil]).toEqual(['w2', at(120_000)]);
  });

  it('two workers claiming at the same time get different companies', async () => {
    await createSyncedCompany(db);
    await createSyncedCompany(db, { company: { cnpj: '11222333000181' } });
    const [a, b] = await Promise.all([
      repo().claimForDist('w1', NOW),
      repo().claimForDist('w2', NOW),
    ]);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(a!.companyId).not.toBe(b!.companyId);
  });

  it('claims WAITING_WINDOW only after dist_not_before', async () => {
    await createSyncedCompany(db, {
      state: { status: 'WAITING_WINDOW', distNotBefore: plusMin(1) },
    });
    expect(await repo().claimForDist('w1', NOW)).toBeNull();
    expect(await repo().claimForDist('w1', plusMin(1))).not.toBeNull();
  });

  it.each([
    { status: 'LOCKED_656' as const, lockedUntil: plusMin(-1) },
    { status: 'RECOVERING_GAPS' as const },
    { status: 'BACKOFF' as const, backoffUntil: plusMin(-1) },
    { status: 'PAUSED_AUTH' as const },
    { status: 'PAUSED_AUDIT' as const },
    { status: 'DISABLED' as const },
    { status: 'ACTIVE' as const, lockedUntil: plusMin(10) },
    { status: 'ACTIVE' as const, backoffUntil: plusMin(10) },
  ])('never claims %o', async (state) => {
    await createSyncedCompany(db, { state });
    expect(await repo().claimForDist('w1', NOW)).toBeNull();
  });

  it('skips excluded companies', async () => {
    const c = await createSyncedCompany(db);
    expect(await repo().claimForDist('w1', NOW, 90_000, [c.companyId])).toBeNull();
  });

  it('renews only a live lease held by the same worker', async () => {
    const c = await createSyncedCompany(db, {
      state: { leaseOwner: 'w1', leaseUntil: at(10_000) },
    });
    expect(await repo().renewLease(c.companyId, 'w2', NOW)).toBe(false);
    expect(await repo().renewLease(c.companyId, 'w1', NOW)).toBe(true);
    expect(await repo().renewLease(c.companyId, 'w1', at(90_000))).toBe(false);
  });

  it('releases only its own lease', async () => {
    const c = await createSyncedCompany(db, {
      state: { leaseOwner: 'w1', leaseUntil: at(10_000) },
    });
    await repo().releaseLease(c.companyId, 'w2');
    expect((await repo().find(c.tenantId, c.companyId))!.leaseOwner).toBe('w1');
    await repo().releaseLease(c.companyId, 'w1');
    expect(await repo().find(c.tenantId, c.companyId)).toMatchObject({
      leaseOwner: null,
      leaseUntil: null,
    });
  });

  it('lists expired locks, backoffs and windows for the TICK job', async () => {
    const locked = await createSyncedCompany(db, {
      state: { status: 'LOCKED_656', lockedUntil: NOW },
    });
    const backoff = await createSyncedCompany(db, {
      company: { cnpj: '11222333000181' },
      state: { status: 'BACKOFF', backoffUntil: plusMin(-1) },
    });
    const window = await createSyncedCompany(db, {
      company: { cnpj: '22333444000172' },
      state: { status: 'WAITING_WINDOW', distNotBefore: plusMin(-1) },
    });
    await createSyncedCompany(db, {
      company: { cnpj: '33444555000163' },
      state: { status: 'LOCKED_656', lockedUntil: plusMin(1) },
    });
    const ids = (await repo().listTickCandidates(NOW)).map((c) => c.companyId).sort();
    expect(ids).toEqual([locked.companyId, backoff.companyId, window.companyId].sort());
  });
});
