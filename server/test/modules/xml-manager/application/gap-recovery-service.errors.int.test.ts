import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createXmHarness, seedRecovering, type XmHarness } from '../../../support/xm-harness.js';
import { consNsuResponse } from '../../../support/recovery-fixtures.js';
import { RecoveryQueueRepo } from '../../../../src/modules/xml-manager/infra/recovery-queue-repo.js';
import {
  xmRecoveryQueue,
  xmSefazRequests,
  xmSyncState,
} from '../../../../src/modules/xml-manager/infra/tables.js';
import { notifications } from '../../../../src/shared/db/tables/notifications.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const T0_PLUS_5 = new Date('2026-11-27T12:05:00.000Z');
const queue = (companyId: string) =>
  db
    .select()
    .from(xmRecoveryQueue)
    .where(eq(xmRecoveryQueue.companyId, companyId))
    .orderBy(asc(xmRecoveryQueue.nsu));
const syncState = async (companyId: string) =>
  (await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId)))[0];

describe('GapRecoveryService.runForCompany — errors', () => {
  let h: XmHarness;
  beforeEach(() => {
    h = createXmHarness();
  });

  it('108 schedules a retry and puts the company in BACKOFF resuming RECOVERING_GAPS', async () => {
    const { companyId } = await seedRecovering(h, { localUltNsu: 5, target: 7, pending: [6, 7] });
    h.transport.enqueue(consNsuResponse('108', 'Servico Paralisado Momentaneamente (curto prazo)'));

    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 1,
      stoppedBy: 'ERROR',
    });
    expect((await queue(companyId))[0]).toMatchObject({
      nsu: 6,
      status: 'PENDING',
      retryCount: 1,
      lastCStat: '108',
      nextAttemptAt: T0_PLUS_5,
    });
    expect(await syncState(companyId)).toMatchObject({
      status: 'BACKOFF',
      backoffUntil: T0_PLUS_5,
      resumeStatus: 'RECOVERING_GAPS',
      localUltNsu: 5,
    });
  });

  it('a transport error is handled like 108', async () => {
    const { companyId } = await seedRecovering(h, { localUltNsu: 5, target: 7, pending: [6, 7] });
    h.transport.enqueueError('ETIMEDOUT');

    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 1,
      stoppedBy: 'ERROR',
    });
    expect((await queue(companyId))[0]).toMatchObject({
      status: 'PENDING',
      retryCount: 1,
      lastCStat: null,
      lastXMotivo: 'ETIMEDOUT',
      nextAttemptAt: T0_PLUS_5,
    });
    expect((await syncState(companyId))!.status).toBe('BACKOFF');
    const [req] = await db
      .select()
      .from(xmSefazRequests)
      .where(eq(xmSefazRequests.companyId, companyId));
    expect(req!.status).toBe('TRANSPORT_ERROR');
  });

  it('an unparseable body is recorded as TRANSPORT_ERROR, logged, and backs off', async () => {
    const { companyId } = await seedRecovering(h, { localUltNsu: 5, target: 7, pending: [6, 7] });
    const errorSpy = vi.spyOn(h.deps.logger, 'error');
    h.transport.enqueue('<html>502 Bad Gateway</html>');

    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 1,
      stoppedBy: 'ERROR',
    });
    expect(
      (await db.select().from(xmSefazRequests).where(eq(xmSefazRequests.companyId, companyId)))[0]!
        .status,
    ).toBe('TRANSPORT_ERROR');
    expect((await queue(companyId))[0]).toMatchObject({ status: 'PENDING', retryCount: 1 });
    expect((await syncState(companyId))!.status).toBe('BACKOFF');
    expect(errorSpy).toHaveBeenCalled();
  });

  it('does not skip ahead while the lowest PENDING item waits for its retry', async () => {
    const { tenantId, companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: 7,
      pending: [6, 7],
    });
    const [six] = await queue(companyId);
    await new RecoveryQueueRepo(db).scheduleRetry(
      tenantId,
      six!.id,
      {
        cStat: '108',
        xMotivo: 'Servico Paralisado Momentaneamente',
        nextAttemptAt: new Date('2026-11-27T12:10:00.000Z'),
      },
      h.clock.now(),
    );

    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 0,
      stoppedBy: 'ERROR',
    });
    expect(h.transport.requests).toHaveLength(0);
  });

  it('an auth error pauses the company (PAUSED_AUTH) and leaves the item PENDING', async () => {
    const { tenantId, companyId } = await seedRecovering(h, {
      localUltNsu: 5,
      target: 7,
      pending: [6, 7],
    });
    h.transport.enqueue(
      consNsuResponse(
        '593',
        'Rejeicao: CNPJ-Base consultado difere do CNPJ-Base do Certificado Digital',
      ),
    );

    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 1,
      stoppedBy: 'ERROR',
    });
    expect(await syncState(companyId)).toMatchObject({
      status: 'PAUSED_AUTH',
      pauseReason: 'CERT_ERROR_593',
    });
    expect((await queue(companyId))[0]).toMatchObject({ status: 'PENDING', retryCount: 0 });
    const n = await db.select().from(notifications).where(eq(notifications.tenantId, tenantId));
    expect(n.map((x) => x.kind)).toEqual(['SYNC_PAUSED_AUTH']);
  });

  it('a document-level rejection marks the item FAILED and recovery continues to completion', async () => {
    const { companyId } = await seedRecovering(h, { localUltNsu: 5, target: 7, pending: [6, 7] });
    h.transport.enqueue(
      consNsuResponse(
        '632',
        'Rejeicao: Solicitacao fora de prazo, a NF-e nao esta mais disponivel para download',
      ),
    );
    h.transport.enqueue(consNsuResponse('137', 'Nenhum documento localizado'));

    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 2,
      stoppedBy: 'DONE',
    });
    expect((await queue(companyId)).map((i) => [i.nsu, i.status, i.lastCStat])).toEqual([
      [6, 'FAILED', '632'],
      [7, 'NOT_FOUND_DISCARDED', '137'],
    ]);
    expect(await syncState(companyId)).toMatchObject({
      status: 'ACTIVE',
      localUltNsu: 7,
      recoveryTargetNsu: null,
    });
  });

  it('589 on a consNSU closes the item as FAILED without changing the company state, and continues', async () => {
    const { companyId } = await seedRecovering(h, { localUltNsu: 5, target: 7, pending: [6, 7] });
    h.transport.enqueue(
      consNsuResponse(
        '589',
        'Rejeicao: Numero do NSU informado superior ao maior NSU do Ambiente Nacional',
      ),
    );
    h.transport.enqueue(consNsuResponse('137', 'Nenhum documento localizado'));

    expect(await h.gapRecovery.runForCompany(companyId)).toEqual({
      processed: 2,
      stoppedBy: 'DONE',
    });
    expect((await queue(companyId)).map((i) => [i.nsu, i.status, i.lastCStat])).toEqual([
      [6, 'FAILED', '589'],
      [7, 'NOT_FOUND_DISCARDED', '137'],
    ]);
    expect((await syncState(companyId))!.status).toBe('ACTIVE');
  });
});
