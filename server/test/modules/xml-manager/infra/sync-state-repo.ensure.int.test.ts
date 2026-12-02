import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { closeTestDb, resetDb, testDb } from '../../../support/db.js';
import {
  createCompany,
  createSefazRequest,
  createSyncState,
  createTenant,
} from '../../../support/factories.js';
import { NOW, plusMin } from '../../../support/sync-state.js';
import { companies } from '../../../../src/shared/companies/tables.js';
import { SyncStateRepo } from '../../../../src/modules/xml-manager/infra/sync-state-repo.js';
import { xmSyncState } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

async function stateOf(companyId: string) {
  const [row] = await db.select().from(xmSyncState).where(eq(xmSyncState.companyId, companyId));
  return row!;
}
const setActive = (id: string, active: boolean) =>
  db.update(companies).set({ active }).where(eq(companies.id, id));

describe('SyncStateRepo.ensureForAllCompanies', () => {
  it('creates missing rows seeded from initial_ult_nsu', async () => {
    const t = await createTenant(db);
    const active = await createCompany(db, t.id, { initialUltNsu: 1234 });
    const inactive = await createCompany(db, t.id, { cnpj: '11222333000181', active: false });
    expect(await new SyncStateRepo(db).ensureForAllCompanies(NOW)).toEqual({
      created: 2,
      disabled: 0,
      reactivated: 0,
      seeded: 0,
    });
    expect(await stateOf(active.id)).toMatchObject({
      status: 'ACTIVE',
      localUltNsu: 1234,
      tenantId: t.id,
    });
    expect((await stateOf(inactive.id)).status).toBe('DISABLED');
  });

  it('disables a deactivated company, remembers its status and clears the lease', async () => {
    const t = await createTenant(db);
    const c = await createCompany(db, t.id);
    await createSyncState(db, c, {
      status: 'LOCKED_656',
      lockedUntil: plusMin(30),
      leaseOwner: 'w1',
      leaseUntil: plusMin(1),
    });
    await setActive(c.id, false);
    expect((await new SyncStateRepo(db).ensureForAllCompanies(NOW)).disabled).toBe(1);
    expect(await stateOf(c.id)).toMatchObject({
      status: 'DISABLED',
      resumeStatus: 'LOCKED_656',
      leaseOwner: null,
      leaseUntil: null,
      lockedUntil: plusMin(30),
    });
  });

  it('keeps the BACKOFF resume status when disabling during backoff', async () => {
    const t = await createTenant(db);
    const c = await createCompany(db, t.id);
    await createSyncState(db, c, {
      status: 'BACKOFF',
      resumeStatus: 'RECOVERING_GAPS',
      backoffUntil: plusMin(5),
    });
    await setActive(c.id, false);
    await new SyncStateRepo(db).ensureForAllCompanies(NOW);
    expect(await stateOf(c.id)).toMatchObject({
      status: 'DISABLED',
      resumeStatus: 'RECOVERING_GAPS',
    });
  });

  it('re-activates to the remembered status, or ACTIVE', async () => {
    const t = await createTenant(db);
    const a = await createCompany(db, t.id);
    const b = await createCompany(db, t.id, { cnpj: '11222333000181' });
    await createSyncState(db, a, {
      status: 'DISABLED',
      resumeStatus: 'PAUSED_AUDIT',
      pauseReason: 'GAP_TOO_LARGE',
    });
    await createSyncState(db, b, { status: 'DISABLED' });
    expect((await new SyncStateRepo(db).ensureForAllCompanies(NOW)).reactivated).toBe(2);
    expect(await stateOf(a.id)).toMatchObject({
      status: 'PAUSED_AUDIT',
      resumeStatus: null,
      pauseReason: 'GAP_TOO_LARGE',
    });
    expect((await stateOf(b.id)).status).toBe('ACTIVE');
  });

  it('copies a changed initial_ult_nsu only while no SEFAZ request exists', async () => {
    const t = await createTenant(db);
    const fresh = await createCompany(db, t.id, { initialUltNsu: 5000 });
    const used = await createCompany(db, t.id, { cnpj: '11222333000181', initialUltNsu: 5000 });
    await createSyncState(db, fresh, { localUltNsu: 0 });
    await createSyncState(db, used, { localUltNsu: 0 });
    await createSefazRequest(db, { tenantId: t.id, companyId: used.id }, { queryType: 'DIST_NSU' });
    expect((await new SyncStateRepo(db).ensureForAllCompanies(NOW)).seeded).toBe(1);
    expect((await stateOf(fresh.id)).localUltNsu).toBe(5000);
    expect((await stateOf(used.id)).localUltNsu).toBe(0);
  });

  it('is idempotent', async () => {
    const t = await createTenant(db);
    await createCompany(db, t.id);
    const repo = new SyncStateRepo(db);
    await repo.ensureForAllCompanies(NOW);
    expect(await repo.ensureForAllCompanies(NOW)).toEqual({
      created: 0,
      disabled: 0,
      reactivated: 0,
      seeded: 0,
    });
  });
});
