import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeTestDb, resetDb, testConfig, testDb } from '../../../support/db.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { FakeSefazTransport } from '../../../support/fake-sefaz-transport.js';
import { createSyncedCompany } from '../../../support/factories.js';
import { plusMin } from '../../../support/sync-state.js';
import { CertificateService } from '../../../../src/shared/companies/certificate-service.js';
import type { QueryType } from '../../../../src/modules/xml-manager/domain/document-types.js';
import {
  SefazGateway,
  rejectionToAppError,
  type DispatchInput,
} from '../../../../src/modules/xml-manager/application/sefaz-gateway.js';
import { xmSefazRequests } from '../../../../src/modules/xml-manager/infra/tables.js';

const db = testDb();
beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeTestDb();
});

function gateway(transport = new FakeSefazTransport()) {
  const config = testConfig();
  return {
    transport,
    gw: new SefazGateway({
      db,
      clock: new FakeClock(),
      config,
      transport,
      certificates: new CertificateService({ db, config }),
    }),
  };
}
const input = (
  c: { tenantId: string; companyId: string },
  queryType: QueryType,
  extra: Partial<DispatchInput> = {},
): DispatchInput => ({
  tenantId: c.tenantId,
  companyId: c.companyId,
  queryType,
  origin:
    queryType === 'DIST_NSU' ? 'SCHEDULER' : queryType === 'EVENT_CIENCIA' ? 'CIENCIA' : 'MANUAL',
  service: queryType === 'EVENT_CIENCIA' ? 'EVENT' : 'DIST',
  body: '<soap/>',
  workerId: 'w1',
  ...extra,
});
const ALL: QueryType[] = ['DIST_NSU', 'CONS_NSU', 'CONS_CH_NFE', 'EVENT_CIENCIA'];
const lease = { leaseOwner: 'w1', leaseUntil: plusMin(1) };

async function expectRejected(
  c: { tenantId: string; companyId: string },
  q: QueryType,
  rejection: unknown,
  extra: Partial<DispatchInput> = {},
) {
  const { gw, transport } = gateway();
  expect(await gw.dispatch(input(c, q, extra))).toEqual({ ok: false, rejection });
  expect(transport.requests).toHaveLength(0);
  expect(await db.select().from(xmSefazRequests)).toHaveLength(0);
}

describe('SefazGateway.dispatch rejections (nothing is sent, nothing is reserved)', () => {
  it.each(ALL)('rejects %s while locked_until > now (Rule 3)', async (q) => {
    const c = await createSyncedCompany(db, {
      state: { status: 'LOCKED_656', lockedUntil: plusMin(10), ...lease },
    });
    await expectRejected(c, q, { reason: 'COMPANY_LOCKED', until: plusMin(10) });
  });

  it.each(ALL)('rejects %s while backoff_until > now', async (q) => {
    const c = await createSyncedCompany(db, {
      state: { status: 'BACKOFF', backoffUntil: plusMin(3), ...lease },
    });
    await expectRejected(c, q, { reason: 'COMPANY_BACKOFF', until: plusMin(3) });
  });

  it.each(['PAUSED_AUTH', 'PAUSED_AUDIT', 'DISABLED'] as const)(
    'rejects any query while %s',
    async (status) => {
      const c = await createSyncedCompany(db, { state: { status, ...lease } });
      await expectRejected(c, 'CONS_CH_NFE', { reason: 'COMPANY_PAUSED', status });
    },
  );

  it('rejects distNSU before dist_not_before (Rule 1)', async () => {
    const c = await createSyncedCompany(db, {
      state: { status: 'WAITING_WINDOW', distNotBefore: plusMin(5), ...lease },
    });
    await expectRejected(c, 'DIST_NSU', { reason: 'WINDOW_NOT_OPEN', until: plusMin(5) });
  });

  it.each(['RECOVERING_GAPS', 'LOCKED_656'] as const)(
    'rejects distNSU while %s even after the lock time',
    async (status) => {
      const c = await createSyncedCompany(db, {
        state: { status, lockedUntil: plusMin(-1), ...lease },
      });
      await expectRejected(c, 'DIST_NSU', { reason: 'COMPANY_PAUSED', status });
    },
  );

  it.each([
    { leaseOwner: null, leaseUntil: null },
    { leaseOwner: 'w2', leaseUntil: plusMin(1) },
    { leaseOwner: 'w1', leaseUntil: plusMin(0) },
  ])('rejects distNSU without a live lease held by the caller (%o)', async (l) => {
    const c = await createSyncedCompany(db, { state: l });
    await expectRejected(c, 'DIST_NSU', { reason: 'LEASE_NOT_HELD' });
  });

  it('lets an ACTIVE company with a live lease through', async () => {
    const c = await createSyncedCompany(db, { state: lease });
    const { gw, transport } = gateway();
    transport.enqueue('<ok/>');
    const out = await gw.dispatch(input(c, 'DIST_NSU', { requestNsu: 0 }));
    expect(out.ok).toBe(true);
    expect(transport.requests).toHaveLength(1);
  });
});

describe('rejectionToAppError', () => {
  it('maps a lock to 409 with pt-BR text', () => {
    const e = rejectionToAppError({
      reason: 'COMPANY_LOCKED',
      until: new Date('2026-11-27T13:05:00.000Z'),
    });
    expect([e.code, e.status, e.message, e.details]).toEqual([
      'COMPANY_LOCKED',
      409,
      'CNPJ bloqueado pela SEFAZ (consumo indevido) até 27/11/2026 10:05.',
      { until: '2026-11-27T13:05:00.000Z' },
    ]);
  });

  it('maps the quota to 429', () => {
    const e = rejectionToAppError({
      reason: 'QUOTA_EXCEEDED',
      used: 18,
      limit: 18,
      retryAt: new Date('2026-11-27T12:30:00.000Z'),
    });
    expect([e.code, e.status, e.message, e.details]).toEqual([
      'QUOTA_EXCEEDED',
      429,
      'Limite de 18 consultas por hora atingido (18/18). Tente novamente a partir de 27/11/2026 09:30.',
      { used: 18, limit: 18, retryAt: '2026-11-27T12:30:00.000Z' },
    ]);
  });
});
