import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { asc } from 'drizzle-orm';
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

describe('RecoveryQueueRepo', () => {
  it('enqueues L+1..S as PENDING, skipping NSUs already stored', async () => {
    const c = await createSyncedCompany(db);
    await createDocument(db, c, { nsu: 7 });
    expect(await new RecoveryQueueRepo(db).enqueueRange(c.tenantId, c.companyId, 5, 10, NOW)).toBe(
      5,
    );
    const rows = await db.select().from(xmRecoveryQueue).orderBy(asc(xmRecoveryQueue.nsu));
    expect(rows.map((r) => r.nsu)).toEqual([5, 6, 8, 9, 10]);
    expect(rows[0]).toMatchObject({
      status: 'PENDING',
      retryCount: 0,
      nextAttemptAt: NOW,
      tenantId: c.tenantId,
    });
  });

  it('is idempotent', async () => {
    const c = await createSyncedCompany(db);
    const repo = new RecoveryQueueRepo(db);
    await repo.enqueueRange(c.tenantId, c.companyId, 1, 3, NOW);
    expect(await repo.enqueueRange(c.tenantId, c.companyId, 1, 4, NOW)).toBe(1);
  });

  it('discards PENDING items up to an NSU with the pt-BR reason', async () => {
    const c = await createSyncedCompany(db);
    const repo = new RecoveryQueueRepo(db);
    await repo.enqueueRange(c.tenantId, c.companyId, 5, 10, NOW);
    expect(await repo.discardPendingUpTo(c.tenantId, c.companyId, 8, NOW)).toBe(4);
    const rows = await db.select().from(xmRecoveryQueue).orderBy(asc(xmRecoveryQueue.nsu));
    expect(rows.map((r) => r.status)).toEqual([
      'NOT_FOUND_DISCARDED',
      'NOT_FOUND_DISCARDED',
      'NOT_FOUND_DISCARDED',
      'NOT_FOUND_DISCARDED',
      'PENDING',
      'PENDING',
    ]);
    expect(rows[0]!.lastXMotivo).toBe('Descartado por ressincronização manual');
    expect(await repo.countByStatus(c.tenantId, c.companyId)).toEqual({
      PENDING: 2,
      RECOVERED: 0,
      NOT_FOUND_DISCARDED: 4,
      FAILED: 0,
    });
  });
});
