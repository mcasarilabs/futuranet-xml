import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, lte } from 'drizzle-orm';
import {
  xmRecoveryQueue,
  type xmSyncState,
} from '../../../../src/modules/xml-manager/infra/tables.js';
import { buildTestApp, signIn, type TestApp } from '../../../support/http.js';
import { resetDb } from '../../../support/db.js';
import { createCompany, createRecoveryItem, createSyncState } from '../../../support/factories.js';

describe('sync admin actions', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await buildTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => resetDb());

  async function setup(state: Record<string, unknown>) {
    const admin = await signIn(t, { role: 'admin' });
    const c = await createCompany(t.db, admin.tenantId!);
    await createSyncState(t.db, c, state as Partial<typeof xmSyncState.$inferInsert>);
    const post = (action: string, payload?: object, cookie = admin.cookie) =>
      t.app.inject({
        method: 'POST',
        url: `/api/xml-manager/companies/${c.id}/actions/${action}`,
        headers: { cookie },
        payload,
      });
    return { admin, c, post };
  }

  it('resume: PAUSED_AUTH → ACTIVE', async () => {
    const { post } = await setup({ status: 'PAUSED_AUTH', pauseReason: 'CERT_ERROR_593' });
    const res = await post('resume');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ACTIVE', pauseReason: null });
  });

  it('resync: PAUSED_AUDIT sets local_ult_nsu and discards PENDING items <= ultNsu', async () => {
    const { c, admin, post } = await setup({
      status: 'PAUSED_AUDIT',
      pauseReason: 'AUDIT_589',
      localUltNsu: 100,
    });
    await createRecoveryItem(t.db, { tenantId: admin.tenantId!, companyId: c.id }, { nsu: 110 });
    await createRecoveryItem(t.db, { tenantId: admin.tenantId!, companyId: c.id }, { nsu: 130 });
    const res = await post('resync', { ultNsu: 120 });
    expect(res.json()).toMatchObject({ status: 'ACTIVE', localUltNsu: 120 });
    const discarded = await t.db
      .select()
      .from(xmRecoveryQueue)
      .where(and(eq(xmRecoveryQueue.companyId, c.id), lte(xmRecoveryQueue.nsu, 120)));
    expect(discarded.map((i) => [i.status, i.lastXMotivo])).toEqual([
      ['NOT_FOUND_DISCARDED', 'Descartado por ressincronização manual'],
    ]);
  });

  it('accept-large-gap: enqueues the stored gap', async () => {
    const { post } = await setup({
      status: 'PAUSED_AUDIT',
      pauseReason: 'GAP_TOO_LARGE',
      localUltNsu: 100,
      recoveryTargetNsu: 6100,
      lockedUntil: new Date('2026-11-27T12:30:00Z'),
    });
    const res = await post('accept-large-gap');
    expect(res.statusCode).toBe(200);
    expect(['LOCKED_656', 'RECOVERING_GAPS']).toContain(res.json().status);
    expect(res.json().recovery).toEqual({ done: 0, total: 6000, targetNsu: 6100 });
  });

  it.each([
    ['resume', { status: 'ACTIVE' }, undefined],
    ['resync', { status: 'PAUSED_AUTH' }, { ultNsu: 5 }],
    ['accept-large-gap', { status: 'PAUSED_AUDIT', pauseReason: 'REQUEST_INVALID_404' }, undefined],
  ])('%s in a disallowed state → 409', async (action, state, payload) => {
    const { post } = await setup(state);
    const res = await post(action, payload);
    expect(res.statusCode).toBe(409);
    expect(res.json().error).toEqual({
      code: 'CONFLICT',
      message: 'Esta ação não está disponível no status atual da sincronização.',
    });
  });

  it('member → 403; negative ultNsu → 400', async () => {
    const { admin, post } = await setup({ status: 'PAUSED_AUDIT' });
    const member = await signIn(t, { role: 'member', tenantId: admin.tenantId! });
    expect((await post('resume', undefined, member.cookie)).statusCode).toBe(403);
    const bad = await post('resync', { ultNsu: -1 });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.code).toBe('VALIDATION_FAILED');
  });
});
