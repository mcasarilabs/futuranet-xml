import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import { createSyncedCompany } from '../../../support/factories.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { ManifestationRepo } from '../../../../src/modules/xml-manager/infra/manifestation-repo.js';
import { xmManifestations } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

const key = (n: number) =>
  '3526111234567800019555001' + String(n).padStart(9, '0') + '1' + '00000001' + '0';

describe('ManifestationRepo', () => {
  it('enqueues once per (company, chNFe, tpEvento)', async () => {
    const c = await createSyncedCompany(db);
    const repo = new ManifestationRepo(db);
    expect(
      await repo.enqueue(c.tenantId, {
        companyId: c.companyId,
        chNfe: key(1),
        documentId: null,
        now: NOW,
      }),
    ).toBe(true);
    expect(
      await repo.enqueue(c.tenantId, {
        companyId: c.companyId,
        chNfe: key(1),
        documentId: null,
        now: NOW,
      }),
    ).toBe(false);
    const [row] = await db.select().from(xmManifestations);
    expect(row).toMatchObject({
      status: 'PENDING',
      tpEvento: '210210',
      nSeqEvento: 1,
      attempts: 0,
      nextAttemptAt: NOW,
    });
  });

  it('claims at most 20 due rows and hides them from a second claim', async () => {
    const c = await createSyncedCompany(db);
    const repo = new ManifestationRepo(db);
    for (let i = 1; i <= 25; i++)
      await repo.enqueue(c.tenantId, {
        companyId: c.companyId,
        chNfe: key(i),
        documentId: null,
        now: NOW,
      });
    await repo.enqueue(c.tenantId, {
      companyId: c.companyId,
      chNfe: key(99),
      documentId: null,
      now: plusMin(10),
    });
    const first = await repo.claimDue(c.tenantId, c.companyId, NOW);
    expect(first).toHaveLength(20);
    expect(first.every((m) => m.nextAttemptAt.getTime() === plusMin(5).getTime())).toBe(true);
    expect(await repo.claimDue(c.tenantId, c.companyId, NOW)).toHaveLength(5);
    expect(await repo.claimDue(c.tenantId, c.companyId, NOW)).toHaveLength(0);
  });

  it('lists only companies whose ciência can be sent now', async () => {
    const ok = await createSyncedCompany(db);
    const locked = await createSyncedCompany(db, {
      company: { cnpj: '11222333000181' },
      state: { status: 'LOCKED_656', lockedUntil: plusMin(10) },
    });
    const paused = await createSyncedCompany(db, {
      company: { cnpj: '22333444000172' },
      state: { status: 'PAUSED_AUTH' },
    });
    const repo = new ManifestationRepo(db);
    for (const c of [ok, locked, paused])
      await repo.enqueue(c.tenantId, {
        companyId: c.companyId,
        chNfe: key(1),
        documentId: null,
        now: NOW,
      });
    expect(await repo.listCompaniesWithDue(NOW)).toEqual([
      { tenantId: ok.tenantId, companyId: ok.companyId },
    ]);
  });
});
