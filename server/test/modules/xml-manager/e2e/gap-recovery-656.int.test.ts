import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { and, asc, eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { distSoapBody, sefazResponseFixture } from '../../../support/fixtures.js';
import { createXmHarness, seedCompany, type XmHarness } from '../../../support/xm-harness.js';
import {
  consNsu138Response,
  consNsuOf,
  consNsuResponse,
} from '../../../support/recovery-fixtures.js';
import {
  xmDocuments,
  xmRecoveryQueue,
  xmSefazRequests,
  xmSyncState,
} from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const ultNsuOf = (body: string) =>
  body.match(/<distNSU><ultNSU>(\d{15})<\/ultNSU><\/distNSU>/)?.[1] ?? null;
const syncState = async (companyId: string) =>
  (await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId)))[0];

describe('e2e: 656 lock and NSU gap recovery', () => {
  let h: XmHarness;
  beforeEach(() => {
    h = createXmHarness();
  });

  it('locks for 65 min, recovers 6..10 via consNSU, then resumes distNSU at 000000000000010', async () => {
    const { companyId } = await seedCompany(h, { initialUltNsu: 5 });

    h.transport.enqueue(sefazResponseFixture('ret-dist-656.xml'));
    await h.tick();
    expect(h.transport.requests).toHaveLength(1);
    expect(ultNsuOf(h.transport.requests[0]!.body)).toBe('000000000000005');
    expect(await syncState(companyId)).toMatchObject({
      status: 'LOCKED_656',
      localUltNsu: 5,
      recoveryTargetNsu: 10,
      lockedUntil: new Date('2026-11-27T13:05:00.000Z'),
    });

    for (let minute = 1; minute <= 64; minute++) {
      h.clock.advanceMinutes(1);
      await h.tick();
    }
    expect(h.transport.requests).toHaveLength(1);
    expect((await syncState(companyId))!.status).toBe('LOCKED_656');

    h.transport.enqueue(consNsu138Response(6));
    h.transport.enqueue(consNsuResponse('137', 'Nenhum documento localizado'));
    h.transport.enqueue(consNsu138Response(8));
    h.transport.enqueue(consNsu138Response(9));
    h.transport.enqueue(consNsu138Response(10));
    h.transport.enqueue(
      distSoapBody({
        cStat: '137',
        xMotivo: 'Nenhum documento localizado',
        ultNsu: 10,
        maxNsu: 10,
      }),
    );
    h.clock.advanceMinutes(1);
    await h.tick();

    expect(h.transport.requests).toHaveLength(7);
    expect(h.transport.requests.slice(1, 6).map(consNsuOf)).toEqual([
      '000000000000006',
      '000000000000007',
      '000000000000008',
      '000000000000009',
      '000000000000010',
    ]);
    const items = await db
      .select()
      .from(xmRecoveryQueue)
      .where(eq(xmRecoveryQueue.companyId, companyId))
      .orderBy(asc(xmRecoveryQueue.nsu));
    expect(items.map((i) => [i.nsu, i.status])).toEqual([
      [6, 'RECOVERED'],
      [7, 'NOT_FOUND_DISCARDED'],
      [8, 'RECOVERED'],
      [9, 'RECOVERED'],
      [10, 'RECOVERED'],
    ]);
    expect(items.filter((i) => i.status === 'RECOVERED').every((i) => i.documentId !== null)).toBe(
      true,
    );
    const recovered = await db
      .select()
      .from(xmDocuments)
      .where(and(eq(xmDocuments.companyId, companyId), eq(xmDocuments.source, 'CONS_NSU')));
    expect(recovered).toHaveLength(4);
    const recoveryCalls = await db
      .select()
      .from(xmSefazRequests)
      .where(and(eq(xmSefazRequests.companyId, companyId), eq(xmSefazRequests.origin, 'RECOVERY')));
    expect(recoveryCalls).toHaveLength(5);

    expect(ultNsuOf(h.transport.requests[6]!.body)).toBe('000000000000010');
    expect(await syncState(companyId)).toMatchObject({
      status: 'WAITING_WINDOW',
      localUltNsu: 10,
      recoveryTargetNsu: null,
      distNotBefore: new Date('2026-11-27T14:10:00.000Z'),
    });
  }, 60_000);
});
