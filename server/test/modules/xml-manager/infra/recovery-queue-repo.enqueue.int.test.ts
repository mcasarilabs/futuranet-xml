import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, asc, eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createDocument, createSyncedCompany } from '../../../support/factories.js';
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

const queue = (companyId: string) =>
  db
    .select()
    .from(xmRecoveryQueue)
    .where(eq(xmRecoveryQueue.companyId, companyId))
    .orderBy(asc(xmRecoveryQueue.nsu));

describe('RecoveryQueueRepo pins used by gap recovery', () => {
  it('never resets an item that is already resolved', async () => {
    const c = await createSyncedCompany(db);
    const repo = new RecoveryQueueRepo(db);
    await repo.enqueueRange(c.tenantId, c.companyId, 8, 8, NOW);
    await db
      .update(xmRecoveryQueue)
      .set({ status: 'NOT_FOUND_DISCARDED', lastCStat: '137' })
      .where(eq(xmRecoveryQueue.companyId, c.companyId));

    expect(await repo.enqueueRange(c.tenantId, c.companyId, 6, 9, NOW)).toBe(3);

    expect((await queue(c.companyId)).map((r) => [r.nsu, r.status])).toEqual([
      [6, 'PENDING'],
      [7, 'PENDING'],
      [8, 'NOT_FOUND_DISCARDED'],
      [9, 'PENDING'],
    ]);
  });

  it('ignores documents that belong to another company', async () => {
    const a = await createSyncedCompany(db);
    const b = await createSyncedCompany(db, { company: { cnpj: '11222333000181' } });
    await createDocument(db, b, { nsu: 6 });

    await new RecoveryQueueRepo(db).enqueueRange(a.tenantId, a.companyId, 6, 6, NOW);

    expect((await queue(a.companyId)).map((r) => r.nsu)).toEqual([6]);
  });

  it('discardPendingUpTo leaves resolved items untouched', async () => {
    const c = await createSyncedCompany(db);
    const repo = new RecoveryQueueRepo(db);
    await repo.enqueueRange(c.tenantId, c.companyId, 6, 9, NOW);
    await db
      .update(xmRecoveryQueue)
      .set({ status: 'RECOVERED', lastCStat: '138' })
      .where(and(eq(xmRecoveryQueue.companyId, c.companyId), eq(xmRecoveryQueue.nsu, 6)));

    expect(await repo.discardPendingUpTo(c.tenantId, c.companyId, 8, NOW)).toBe(2);

    expect((await queue(c.companyId)).map((r) => [r.nsu, r.status, r.lastXMotivo])).toEqual([
      [6, 'RECOVERED', null],
      [7, 'NOT_FOUND_DISCARDED', 'Descartado por ressincronização manual'],
      [8, 'NOT_FOUND_DISCARDED', 'Descartado por ressincronização manual'],
      [9, 'PENDING', null],
    ]);
  });
});
