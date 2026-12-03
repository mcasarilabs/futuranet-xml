import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createXmHarness, seedRecovering, type XmHarness } from '../../../support/xm-harness.js';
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

const queue = (companyId: string) =>
  db
    .select()
    .from(xmRecoveryQueue)
    .where(eq(xmRecoveryQueue.companyId, companyId))
    .orderBy(asc(xmRecoveryQueue.nsu));
const syncState = async (companyId: string) =>
  (await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId)))[0];

describe('GapRecoveryService.runForCompany — resolution', () => {
  let h: XmHarness;
  beforeEach(() => {
    h = createXmHarness();
  });

  it('queries PENDING NSUs ascending via consNSU (origin RECOVERY) and resolves 138/137', async () => {
    const { companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: 8,
      pending: [8, 6, 7],
    });
    h.transport.enqueue(consNsu138Response(6));
    h.transport.enqueue(consNsuResponse('137', 'Nenhum documento localizado'));
    h.transport.enqueue(consNsu138Response(8));

    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 3,
      stoppedBy: 'DONE',
    });

    expect(h.transport.requests.map(consNsuOf)).toEqual([
      '000000000000006',
      '000000000000007',
      '000000000000008',
    ]);
    const items = await queue(companyId);
    expect(items.map((i) => [i.nsu, i.status, i.lastCStat])).toEqual([
      [6, 'RECOVERED', '138'],
      [7, 'NOT_FOUND_DISCARDED', '137'],
      [8, 'RECOVERED', '138'],
    ]);
    const docs = await db
      .select()
      .from(xmDocuments)
      .where(eq(xmDocuments.companyId, companyId))
      .orderBy(asc(xmDocuments.nsu));
    expect(docs.map((d) => [d.nsu, d.source, d.docType])).toEqual([
      [6, 'CONS_NSU', 'RES_NFE'],
      [8, 'CONS_NSU', 'RES_NFE'],
    ]);
    expect(items[0]!.documentId).toBe(docs[0]!.id);
    expect(items[2]!.documentId).toBe(docs[1]!.id);
    const reqs = await db
      .select()
      .from(xmSefazRequests)
      .where(eq(xmSefazRequests.companyId, companyId))
      .orderBy(asc(xmSefazRequests.requestNsu));
    expect(reqs.map((r) => [r.queryType, r.origin, r.requestNsu, r.cStat, r.status])).toEqual([
      ['CONS_NSU', 'RECOVERY', 6, '138', 'COMPLETED'],
      ['CONS_NSU', 'RECOVERY', 7, '137', 'COMPLETED'],
      ['CONS_NSU', 'RECOVERY', 8, '138', 'COMPLETED'],
    ]);
    expect(await syncState(companyId)).toMatchObject({
      status: 'ACTIVE',
      localUltNsu: 8,
      recoveryTargetNsu: null,
    });
  });

  it('completes without any SEFAZ call when nothing is PENDING up to the target', async () => {
    const { companyId } = await seedRecovering(h, { localUltNsu: 5, target: 10, pending: [] });
    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 0,
      stoppedBy: 'DONE',
    });
    expect(h.transport.requests).toHaveLength(0);
    expect(await syncState(companyId)).toMatchObject({
      status: 'ACTIVE',
      localUltNsu: 10,
      recoveryTargetNsu: null,
    });
  });

  it('only considers PENDING items up to recoveryTargetNsu', async () => {
    const { companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: 6,
      pending: [6, 12],
    });
    h.transport.enqueue(consNsuResponse('137', 'Nenhum documento localizado'));
    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 1,
      stoppedBy: 'DONE',
    });
    expect((await queue(companyId)).map((i) => [i.nsu, i.status])).toEqual([
      [6, 'NOT_FOUND_DISCARDED'],
      [12, 'PENDING'],
    ]);
    expect(await syncState(companyId)).toMatchObject({ status: 'ACTIVE', localUltNsu: 6 });
  });

  it('does nothing when the company is not RECOVERING_GAPS', async () => {
    const { companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: 7,
      pending: [6, 7],
      status: 'ACTIVE',
    });
    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 0,
      stoppedBy: 'DONE',
    });
    expect(h.transport.requests).toHaveLength(0);
  });

  it('treats a 138 without any docZip as "not found"', async () => {
    const { companyId } = await seedRecovering(h, { localUltNsu: 5, target: 6, pending: [6] });
    h.transport.enqueue(consNsuResponse('138', 'Documento localizado'));
    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 1,
      stoppedBy: 'DONE',
    });
    expect((await queue(companyId))[0]).toMatchObject({
      status: 'NOT_FOUND_DISCARDED',
      lastCStat: '138',
    });
  });
});
