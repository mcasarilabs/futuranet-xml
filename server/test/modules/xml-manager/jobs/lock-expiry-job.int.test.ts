import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestDb, resetDb, testDb, testDeps } from '../../../support/db.js';
import { createSyncedCompany } from '../../../support/factories.js';
import { plusMin } from '../../../support/sync-state.js';
import { createLockExpiryJob } from '../../../../src/modules/xml-manager/jobs/lock-expiry-job.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

describe('lock-expiry job', () => {
  it('applies TICK to expired locks, backoffs and windows only', async () => {
    const recovering = await createSyncedCompany(db, {
      state: { status: 'LOCKED_656', lockedUntil: plusMin(-1), recoveryTargetNsu: 10 },
    });
    const unlocked = await createSyncedCompany(db, {
      company: { cnpj: '11222333000181' },
      state: { status: 'LOCKED_656', lockedUntil: plusMin(0) },
    });
    const stillLocked = await createSyncedCompany(db, {
      company: { cnpj: '22333444000172' },
      state: { status: 'LOCKED_656', lockedUntil: plusMin(1) },
    });
    const backoff = await createSyncedCompany(db, {
      company: { cnpj: '33444555000163' },
      state: {
        status: 'BACKOFF',
        backoffUntil: plusMin(-1),
        resumeStatus: 'RECOVERING_GAPS',
        recoveryTargetNsu: 3,
      },
    });
    const window = await createSyncedCompany(db, {
      company: { cnpj: '44555666000154' },
      state: { status: 'WAITING_WINDOW', distNotBefore: plusMin(-1) },
    });

    await createLockExpiryJob().run(testDeps(), 'w1');

    const repo = new SyncStateRepo(db);
    const status = async (c: { tenantId: string; companyId: string }) =>
      (await repo.find(c.tenantId, c.companyId))!.status;
    expect(await status(recovering)).toBe('RECOVERING_GAPS');
    expect(await status(unlocked)).toBe('ACTIVE');
    expect(await status(stillLocked)).toBe('LOCKED_656');
    expect(await status(backoff)).toBe('RECOVERING_GAPS');
    expect(await status(window)).toBe('ACTIVE');
  });

  it('has a stable name', () => {
    expect(createLockExpiryJob().name).toBe('xml-manager.lock-expiry');
  });
});
