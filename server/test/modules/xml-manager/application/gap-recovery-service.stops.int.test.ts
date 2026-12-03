import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createSefazRequest } from '../../../support/factories.js';
import { createXmHarness, seedRecovering, type XmHarness } from '../../../support/xm-harness.js';
import { consNsu138Response, consNsuResponse } from '../../../support/recovery-fixtures.js';
import { xmRecoveryQueue, xmSyncState } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const queue = (companyId: string) =>
  db
    .select()
    .from(xmRecoveryQueue)
    .where(eq(xmRecoveryQueue.companyId, companyId))
    .orderBy(asc(xmRecoveryQueue.nsu));
const syncState = async (companyId: string) =>
  (await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId)))[0];

describe('GapRecoveryService.runForCompany — stop conditions', () => {
  let h: XmHarness;
  beforeEach(() => {
    h = createXmHarness();
  });

  it('656 locks the company for 65 min, keeps the item PENDING and stops', async () => {
    const { companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: 8,
      pending: [6, 7, 8],
    });
    h.transport.enqueue(consNsu138Response(6));
    h.transport.enqueue(consNsuResponse('656', 'Rejeicao: Consumo Indevido'));

    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 2,
      stoppedBy: 'LOCK',
    });
    expect(h.transport.requests).toHaveLength(2);
    expect((await queue(companyId)).map((i) => [i.nsu, i.status, i.retryCount])).toEqual([
      [6, 'RECOVERED', 0],
      [7, 'PENDING', 0],
      [8, 'PENDING', 0],
    ]);
    expect(await syncState(companyId)).toMatchObject({
      status: 'LOCKED_656',
      lockedUntil: new Date('2026-11-27T13:05:00.000Z'),
      localUltNsu: 5,
      recoveryTargetNsu: 8,
    });

    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 0,
      stoppedBy: 'DONE',
    });
    expect(h.transport.requests).toHaveLength(2);
  });

  it('stops after 15 recovery calls in the rolling hour', async () => {
    const { companyId } = await seedRecovering(h, {
      localUltNsu: 0,
      target: 17,
      pending: range(1, 17),
    });
    for (let i = 0; i < 15; i++)
      h.transport.enqueue(consNsuResponse('137', 'Nenhum documento localizado'));

    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 15,
      stoppedBy: 'QUOTA',
    });
    expect(h.transport.requests).toHaveLength(15);
    expect(
      (await queue(companyId)).filter((i) => i.status === 'PENDING').map((i) => i.nsu),
    ).toEqual([16, 17]);
    expect((await syncState(companyId))!.status).toBe('RECOVERING_GAPS');

    h.clock.advanceMinutes(59);
    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 0,
      stoppedBy: 'QUOTA',
    });
    expect(h.transport.requests).toHaveLength(15);
  });

  it('manual point queries in the window reduce what recovery may use', async () => {
    const c = await seedRecovering(h, { localUltNsu: 0, target: 10, pending: range(1, 10) });
    for (let i = 0; i < 12; i++) {
      await createSefazRequest(db, c, {
        queryType: 'CONS_CH_NFE',
        origin: 'MANUAL',
        cStat: '137',
        startedAt: new Date('2026-11-27T11:50:00.000Z'),
      });
    }
    for (let i = 0; i < 3; i++)
      h.transport.enqueue(consNsuResponse('137', 'Nenhum documento localizado'));

    expect(await h.gapRecovery.runForCompany(c.companyId)).toEqual({
      processed: 3,
      stoppedBy: 'QUOTA',
    });
    expect(h.transport.requests).toHaveLength(3);
  });

  it('a company that is still locked is never called (gateway rejection COMPANY_LOCKED → LOCK)', async () => {
    const { companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: 7,
      pending: [6, 7],
      lockedUntil: new Date('2026-11-27T12:30:00.000Z'),
    });
    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 0,
      stoppedBy: 'LOCK',
    });
    expect(h.transport.requests).toHaveLength(0);
  });
});
