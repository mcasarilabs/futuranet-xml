import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createSyncedCompany, createTenant } from '../../../support/factories.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { TEST_CNPJ } from '../../../support/test-certificate.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

describe('SyncStateRepo', () => {
  it('maps a row to SyncStateRecord', async () => {
    const c = await createSyncedCompany(db, {
      state: {
        localUltNsu: 42,
        lastCstat: '137',
        lastXmotivo: 'Nenhum documento localizado',
        lockedUntil: plusMin(5),
      },
    });
    const rec = await new SyncStateRepo(db).find(c.tenantId, c.companyId);
    expect(rec).toMatchObject({
      companyId: c.companyId,
      tenantId: c.tenantId,
      status: 'ACTIVE',
      localUltNsu: 42,
      lastCStat: '137',
      lastXMotivo: 'Nenhum documento localizado',
      lockedUntil: plusMin(5),
      leaseOwner: null,
    });
  });

  it('hides another tenant', async () => {
    const c = await createSyncedCompany(db);
    const other = await createTenant(db);
    expect(await new SyncStateRepo(db).find(other.id, c.companyId)).toBeNull();
  });

  it('saves a whole state inside a transaction with FOR UPDATE', async () => {
    const c = await createSyncedCompany(db);
    await db.transaction(async (tx) => {
      const repo = new SyncStateRepo(tx);
      const current = await repo.getForUpdate(c.tenantId, c.companyId);
      await repo.save(
        c.tenantId,
        {
          ...current,
          status: 'WAITING_WINDOW',
          distNotBefore: plusMin(65),
          localUltNsu: 7,
          lastCStat: '138',
        },
        NOW,
        { lastSuccessAt: NOW },
      );
    });
    const rec = await new SyncStateRepo(db).find(c.tenantId, c.companyId);
    expect(rec).toMatchObject({
      status: 'WAITING_WINDOW',
      distNotBefore: plusMin(65),
      localUltNsu: 7,
      lastCStat: '138',
      lastSuccessAt: NOW,
    });
  });

  it('getForUpdate rejects an unknown company with NOT_FOUND', async () => {
    const c = await createSyncedCompany(db);
    await expect(
      db.transaction((tx) =>
        new SyncStateRepo(tx).getForUpdate(c.tenantId, '00000000-0000-0000-0000-000000000000'),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('returns the company context used to build requests', async () => {
    const c = await createSyncedCompany(db);
    expect(await new SyncStateRepo(db).companyContext(c.companyId)).toEqual({
      tenantId: c.tenantId,
      companyId: c.companyId,
      cnpj: TEST_CNPJ,
      uf: 'SP',
      environment: 2,
      active: true,
    });
  });
});
