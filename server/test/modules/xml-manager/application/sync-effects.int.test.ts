import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { asc } from 'drizzle-orm';
import { closeTestDb, resetDb, testConfig, testDb } from '../../../support/db.js';
import { createDocument, createSyncedCompany } from '../../../support/factories.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { notifications } from '../../../../src/shared/db/tables/notifications.js';
import {
  applySyncEvent,
  toSyncConfig,
} from '../../../../src/modules/xml-manager/application/sync-effects.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';
import { xmRecoveryQueue } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
const cfg = toSyncConfig(testConfig());
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const dist = (cStat: string, ultNsu: number | null, maxNsu: number | null) => ({
  kind: 'DIST_RESPONSE' as const,
  cStat,
  xMotivo: 'motivo',
  ultNsu,
  maxNsu,
  docCount: 0,
});

describe('applySyncEvent', () => {
  it('maps AppConfig to SyncConfig', () => {
    expect(cfg).toEqual({ lockMinutes: 65, windowMinutes: 65, maxGapEnqueue: 5000 });
  });

  it('656 persists the lock and enqueues the gap in the same transaction', async () => {
    const c = await createSyncedCompany(db, { state: { localUltNsu: 4 } });
    await createDocument(db, c, { nsu: 7 });
    await db.transaction((tx) => applySyncEvent(tx, c, dist('656', 10, 10), NOW, cfg));
    expect(await new SyncStateRepo(db).find(c.tenantId, c.companyId)).toMatchObject({
      status: 'LOCKED_656',
      lockedUntil: plusMin(65),
      recoveryTargetNsu: 10,
      localUltNsu: 4,
    });
    expect(
      (await db.select().from(xmRecoveryQueue).orderBy(asc(xmRecoveryQueue.nsu))).map((r) => r.nsu),
    ).toEqual([5, 6, 8, 9, 10]);
  });

  it('writes a pt-BR notification for NOTIFY effects', async () => {
    const c = await createSyncedCompany(db);
    await db.transaction((tx) => applySyncEvent(tx, c, dist('593', null, null), NOW, cfg));
    const [n] = await db.select().from(notifications);
    expect(n).toMatchObject({
      tenantId: c.tenantId,
      companyId: c.companyId,
      kind: 'SYNC_PAUSED_AUTH',
      readAt: null,
      messagePt:
        'Sincronização pausada: a SEFAZ recusou o certificado digital (cStat 593). Verifique o certificado e clique em "Retomar".',
    });
  });

  it('reports CONTINUE_DIST and stores lastSuccessAt', async () => {
    const c = await createSyncedCompany(db);
    const r = await db.transaction((tx) =>
      applySyncEvent(tx, c, dist('138', 5, 9), NOW, cfg, { lastSuccessAt: NOW }),
    );
    expect(r.continueDist).toBe(true);
    expect(await new SyncStateRepo(db).find(c.tenantId, c.companyId)).toMatchObject({
      status: 'ACTIVE',
      localUltNsu: 5,
      lastSuccessAt: NOW,
    });
  });

  it('applies DISCARD_PENDING_UP_TO on admin resync', async () => {
    const c = await createSyncedCompany(db, {
      state: { status: 'PAUSED_AUDIT', pauseReason: 'AUDIT_589' },
    });
    await db.insert(xmRecoveryQueue).values(
      [3, 8].map((nsu) => ({
        tenantId: c.tenantId,
        companyId: c.companyId,
        nsu,
        nextAttemptAt: NOW,
      })),
    );
    await db.transaction((tx) =>
      applySyncEvent(tx, c, { kind: 'ADMIN_RESYNC', ultNsu: 3 }, NOW, cfg),
    );
    const items = await db.select().from(xmRecoveryQueue).orderBy(asc(xmRecoveryQueue.nsu));
    expect(items.map((i) => [i.nsu, i.status])).toEqual([
      [3, 'NOT_FOUND_DISCARDED'],
      [8, 'PENDING'],
    ]);
  });

  it('rolls back everything when the transaction fails', async () => {
    const c = await createSyncedCompany(db, { state: { localUltNsu: 4 } });
    await expect(
      db.transaction(async (tx) => {
        await applySyncEvent(tx, c, dist('656', 10, 10), NOW, cfg);
        throw new Error('crash after state change');
      }),
    ).rejects.toThrow('crash after state change');
    expect((await new SyncStateRepo(db).find(c.tenantId, c.companyId))!.status).toBe('ACTIVE');
    expect(await db.select().from(xmRecoveryQueue)).toHaveLength(0);
  });
});
