import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createSyncedCompany, createTenant } from '../../../support/factories.js';
import { NOW } from '../../../support/sync-state.js';
import { RecoveryQueueRepo } from '../../../../src/modules/xml-manager/infra/recovery-queue-repo.js';
import { xmRecoveryQueue } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

async function seed() {
  const c = await createSyncedCompany(db);
  await new RecoveryQueueRepo(db).enqueueRange(c.tenantId, c.companyId, 1, 30, NOW);
  await db
    .update(xmRecoveryQueue)
    .set({ status: 'NOT_FOUND_DISCARDED' })
    .where(
      and(eq(xmRecoveryQueue.companyId, c.companyId), inArray(xmRecoveryQueue.nsu, [1, 2, 3])),
    );
  return c;
}

describe('RecoveryQueueRepo listing', () => {
  it('pages items ascending by NSU and filters by status', async () => {
    const c = await seed();
    const repo = new RecoveryQueueRepo(db);
    const page2 = await repo.listPaged(c.tenantId, c.companyId, { page: 2, pageSize: 25 });
    expect(page2.total).toBe(30);
    expect(page2.items.map((i) => i.nsu)).toEqual([26, 27, 28, 29, 30]);

    const discarded = await repo.listPaged(c.tenantId, c.companyId, {
      status: 'NOT_FOUND_DISCARDED',
      page: 1,
      pageSize: 25,
    });
    expect(discarded.items.map((i) => i.nsu)).toEqual([1, 2, 3]);
    expect(discarded.total).toBe(3);
  });

  it('returns nothing for a company of another tenant', async () => {
    const c = await seed();
    const other = await createTenant(db);
    expect(
      await new RecoveryQueueRepo(db).listPaged(other.id, c.companyId, { page: 1, pageSize: 25 }),
    ).toEqual({ items: [], page: 1, pageSize: 25, total: 0 });
  });

  it('countByStatus (M2) is tenant-scoped and has a zero for every status', async () => {
    const c = await seed();
    const repo = new RecoveryQueueRepo(db);
    expect(await repo.countByStatus(c.tenantId, c.companyId)).toEqual({
      PENDING: 27,
      RECOVERED: 0,
      NOT_FOUND_DISCARDED: 3,
      FAILED: 0,
    });
    const other = await createTenant(db);
    expect(await repo.countByStatus(other.id, c.companyId)).toEqual({
      PENDING: 0,
      RECOVERED: 0,
      NOT_FOUND_DISCARDED: 0,
      FAILED: 0,
    });
  });
});
