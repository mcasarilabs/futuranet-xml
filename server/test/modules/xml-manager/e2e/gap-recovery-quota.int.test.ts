import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { distSoapBody } from '../../../support/fixtures.js';
import { accessKey } from '../../../support/nfe-docs.js';
import { createXmHarness, seedRecovering, type XmHarness } from '../../../support/xm-harness.js';
import { consNsuOf, consNsuResponse } from '../../../support/recovery-fixtures.js';
import { xmRecoveryQueue, xmSyncState } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const nsus = (a: number, b: number) => range(a, b).map((n) => String(n).padStart(15, '0'));
const notFound = () => consNsuResponse('137', 'Nenhum documento localizado');
const syncState = async (companyId: string) =>
  (await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId)))[0];
const pendingNsus = async (companyId: string) =>
  (
    await db
      .select()
      .from(xmRecoveryQueue)
      .where(eq(xmRecoveryQueue.companyId, companyId))
      .orderBy(asc(xmRecoveryQueue.nsu))
  )
    .filter((i) => i.status === 'PENDING')
    .map((i) => i.nsu);

describe('e2e: recovery point-query quota', () => {
  let h: XmHarness;
  beforeEach(() => {
    h = createXmHarness();
  });

  it('uses 15 calls, keeps 3 for manual lookups, and finishes after the rolling hour', async () => {
    const { tenantId, companyId } = await seedRecovering(h, {
      localUltNsu: 0,
      target: 20,
      pending: range(1, 20),
      status: 'LOCKED_656',
      lockedUntil: new Date('2026-11-27T12:00:00.000Z'),
    });

    for (let i = 0; i < 15; i++) h.transport.enqueue(notFound());
    await h.tick();
    expect(h.transport.requests.map(consNsuOf)).toEqual(nsus(1, 15));
    expect(await pendingNsus(companyId)).toEqual([16, 17, 18, 19, 20]);
    expect((await syncState(companyId))!.status).toBe('RECOVERING_GAPS');

    h.clock.advanceMinutes(59);
    await h.tick();
    expect(h.transport.requests).toHaveLength(15);
    h.transport.enqueue(notFound());
    const manual = await h.gateway.dispatch({
      tenantId,
      companyId,
      queryType: 'CONS_CH_NFE',
      origin: 'MANUAL',
      service: 'DIST',
      chNFe: accessKey(999),
      body: '<manual-lookup/>',
    });
    expect(manual.ok).toBe(true);
    expect(h.transport.requests).toHaveLength(16);

    for (let i = 0; i < 5; i++) h.transport.enqueue(notFound());
    h.transport.enqueue(
      distSoapBody({
        cStat: '137',
        xMotivo: 'Nenhum documento localizado',
        ultNsu: 20,
        maxNsu: 20,
      }),
    );
    h.clock.advanceMinutes(1);
    await h.tick();

    expect(h.transport.requests).toHaveLength(22);
    expect(h.transport.requests.slice(16, 21).map(consNsuOf)).toEqual(nsus(16, 20));
    expect(h.transport.requests[21]!.body).toContain('<ultNSU>000000000000020</ultNSU>');
    expect(await pendingNsus(companyId)).toEqual([]);
    expect(await syncState(companyId)).toMatchObject({
      status: 'WAITING_WINDOW',
      localUltNsu: 20,
      recoveryTargetNsu: null,
    });
  }, 60_000);
});
