import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createDocument, createSyncedCompany, createTenant } from '../../../support/factories.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { RecoveryQueueRepo } from '../../../../src/modules/xml-manager/infra/recovery-queue-repo.js';
import { xmRecoveryQueue } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const repo = () => new RecoveryQueueRepo(db);
const rows = (companyId: string) =>
  db
    .select()
    .from(xmRecoveryQueue)
    .where(eq(xmRecoveryQueue.companyId, companyId))
    .orderBy(asc(xmRecoveryQueue.nsu));
async function seed(from: number, to: number) {
  const c = await createSyncedCompany(db);
  await repo().enqueueRange(c.tenantId, c.companyId, from, to, NOW);
  return c;
}

describe('RecoveryQueueRepo item operations', () => {
  it('nextPending returns the lowest PENDING NSU up to the limit', async () => {
    const c = await seed(6, 9);
    expect((await repo().nextPending(c.tenantId, c.companyId, 9))?.nsu).toBe(6);
    const [six] = await rows(c.companyId);
    await repo().markNotFound(
      c.tenantId,
      six!.id,
      { cStat: '137', xMotivo: 'Nenhum documento localizado' },
      NOW,
    );
    expect((await repo().nextPending(c.tenantId, c.companyId, 9))?.nsu).toBe(7);
    expect(await repo().nextPending(c.tenantId, c.companyId, 5)).toBeNull();
    expect((await repo().nextPending(c.tenantId, c.companyId, null))?.nsu).toBe(7);
  });

  it('marks items RECOVERED, NOT_FOUND_DISCARDED and FAILED with cStat/xMotivo', async () => {
    const c = await seed(6, 8);
    const docId = await createDocument(db, c, { nsu: 6 });
    const [a, b, d] = await rows(c.companyId);
    await repo().markRecovered(
      c.tenantId,
      a!.id,
      { documentId: docId, cStat: '138', xMotivo: 'Documento localizado' },
      NOW,
    );
    await repo().markNotFound(
      c.tenantId,
      b!.id,
      { cStat: '137', xMotivo: 'Nenhum documento localizado' },
      NOW,
    );
    await repo().markFailed(
      c.tenantId,
      d!.id,
      { cStat: '632', xMotivo: 'Rejeicao: Solicitacao fora de prazo' },
      NOW,
    );

    const r = await rows(c.companyId);
    expect(r.map((i) => [i.nsu, i.status, i.lastCStat])).toEqual([
      [6, 'RECOVERED', '138'],
      [7, 'NOT_FOUND_DISCARDED', '137'],
      [8, 'FAILED', '632'],
    ]);
    expect(r[0]!.documentId).toBe(docId);
  });

  it('scheduleRetry keeps the item PENDING, increments retryCount and sets nextAttemptAt', async () => {
    const c = await seed(6, 6);
    const [item] = await rows(c.companyId);
    await repo().scheduleRetry(
      c.tenantId,
      item!.id,
      { cStat: '108', xMotivo: 'Servico Paralisado Momentaneamente', nextAttemptAt: plusMin(5) },
      NOW,
    );
    const [after] = await rows(c.companyId);
    expect(after).toMatchObject({
      status: 'PENDING',
      retryCount: 1,
      lastCStat: '108',
      nextAttemptAt: plusMin(5),
    });
  });

  it('countPending counts PENDING up to a limit (null = all)', async () => {
    const c = await seed(6, 10);
    expect(await repo().countPending(c.tenantId, c.companyId, 8)).toBe(3);
    expect(await repo().countPending(c.tenantId, c.companyId, null)).toBe(5);
  });

  it('never re-resolves an item and never touches another tenant', async () => {
    const c = await seed(6, 6);
    const other = await createTenant(db);
    const [item] = await rows(c.companyId);
    await repo().markFailed(other.id, item!.id, { cStat: '632', xMotivo: 'x' }, NOW);
    expect((await rows(c.companyId))[0]!.status).toBe('PENDING');
    expect(await repo().nextPending(other.id, c.companyId, null)).toBeNull();
    expect(await repo().countPending(other.id, c.companyId, null)).toBe(0);

    await repo().markNotFound(
      c.tenantId,
      item!.id,
      { cStat: '137', xMotivo: 'Nenhum documento localizado' },
      NOW,
    );
    await repo().markFailed(c.tenantId, item!.id, { cStat: '632', xMotivo: 'x' }, NOW);
    expect((await rows(c.companyId))[0]).toMatchObject({
      status: 'NOT_FOUND_DISCARDED',
      lastCStat: '137',
    });
  });
});
