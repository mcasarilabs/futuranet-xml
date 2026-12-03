import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestDb, resetDb, testConfig, testDb } from '../../../support/db.js';
import { createSyncedCompany } from '../../../support/factories.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import {
  applySyncEvent,
  toSyncConfig,
} from '../../../../src/modules/xml-manager/application/sync-effects.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';

const db = testDb();
const cfg = toSyncConfig(testConfig());
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const find = (c: { tenantId: string; companyId: string }) =>
  new SyncStateRepo(db).find(c.tenantId, c.companyId);

describe('applySyncEvent with the events used by gap recovery', () => {
  it('RECOVERY_COMPLETE advances localUltNsu to the target and goes ACTIVE', async () => {
    const c = await createSyncedCompany(db, {
      state: { status: 'RECOVERING_GAPS', localUltNsu: 5, recoveryTargetNsu: 10 },
    });
    const r = await db.transaction((tx) =>
      applySyncEvent(tx, c, { kind: 'RECOVERY_COMPLETE' }, NOW, cfg),
    );
    expect(r.effects).toEqual([]);
    expect(await find(c)).toMatchObject({
      status: 'ACTIVE',
      localUltNsu: 10,
      recoveryTargetNsu: null,
    });
  });

  it('POINT_RESPONSE 656 locks for 65 minutes and keeps the target and the local NSU', async () => {
    const c = await createSyncedCompany(db, {
      state: { status: 'RECOVERING_GAPS', localUltNsu: 5, recoveryTargetNsu: 10 },
    });
    await db.transaction((tx) =>
      applySyncEvent(
        tx,
        c,
        {
          kind: 'POINT_RESPONSE',
          queryType: 'CONS_NSU',
          cStat: '656',
          xMotivo: 'Rejeicao: Consumo Indevido',
        },
        NOW,
        cfg,
      ),
    );
    expect(await find(c)).toMatchObject({
      status: 'LOCKED_656',
      lockedUntil: plusMin(65),
      localUltNsu: 5,
      recoveryTargetNsu: 10,
    });
  });

  it('POINT_RESPONSE 108 backs off, and the next TICK after the backoff resumes RECOVERING_GAPS', async () => {
    const c = await createSyncedCompany(db, {
      state: { status: 'RECOVERING_GAPS', localUltNsu: 5, recoveryTargetNsu: 10 },
    });
    await db.transaction((tx) =>
      applySyncEvent(
        tx,
        c,
        {
          kind: 'POINT_RESPONSE',
          queryType: 'CONS_NSU',
          cStat: '108',
          xMotivo: 'Servico Paralisado Momentaneamente',
        },
        NOW,
        cfg,
      ),
    );
    expect(await find(c)).toMatchObject({
      status: 'BACKOFF',
      backoffUntil: plusMin(5),
      resumeStatus: 'RECOVERING_GAPS',
      recoveryTargetNsu: 10,
    });

    await db.transaction((tx) => applySyncEvent(tx, c, { kind: 'TICK' }, plusMin(5), cfg));
    expect(await find(c)).toMatchObject({
      status: 'RECOVERING_GAPS',
      backoffUntil: null,
      resumeStatus: null,
      recoveryTargetNsu: 10,
    });
  });
});
