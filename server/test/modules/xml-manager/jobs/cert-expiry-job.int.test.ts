import { beforeEach, describe, expect, it } from 'vitest';
import { asc } from 'drizzle-orm';
import {
  createCertExpiryJob,
  runCertExpiryCheck,
} from '../../../../src/modules/xml-manager/jobs/cert-expiry-job.js';
import { notifications } from '../../../../src/shared/db/tables/notifications.js';
import type { ModuleDeps } from '../../../../src/shared/module.js';
import { FakeClock } from '../../../support/fake-clock.js';
import { resetDb, testDb, testDeps } from '../../../support/db.js';
import { createCertificate, createTenant } from '../../../support/factories.js';

const db = testDb();

describe('cert-expiry job', () => {
  let clock: FakeClock;
  let deps: ModuleDeps;
  let tenantId: string;
  beforeEach(async () => {
    await resetDb();
    clock = new FakeClock();
    deps = testDeps({ clock });
    tenantId = (await createTenant(db)).id;
  });
  const rows = () => db.select().from(notifications).orderBy(asc(notifications.createdAt));

  it('notifies once per threshold: 30 → 15 → 7 → expired', async () => {
    await createCertificate(db, tenantId, {
      commonName: 'ACME LTDA:12345678000195',
      validTo: new Date('2026-12-20T12:00:00Z'),
    });
    expect(await runCertExpiryCheck(deps)).toEqual({ created: 1 });
    expect(await runCertExpiryCheck(deps)).toEqual({ created: 0 });
    const [first] = await rows();
    expect(first).toMatchObject({
      tenantId,
      companyId: null,
      kind: 'CERT_EXPIRING_30',
      messagePt:
        'O certificado digital ACME LTDA:12345678000195 vence em 30 dias (20/12/2026 09:00).',
    });
    clock.set(new Date('2026-12-10T12:00:00Z'));
    await runCertExpiryCheck(deps);
    clock.set(new Date('2026-12-15T12:00:00Z'));
    await runCertExpiryCheck(deps);
    clock.set(new Date('2026-12-21T12:00:00Z'));
    await runCertExpiryCheck(deps);
    await runCertExpiryCheck(deps);
    const all = await rows();
    expect(all.map((n) => n.kind)).toEqual([
      'CERT_EXPIRING_30',
      'CERT_EXPIRING_15',
      'CERT_EXPIRING_7',
      'CERT_EXPIRED',
    ]);
    expect(all[3]!.messagePt).toBe(
      'O certificado digital ACME LTDA:12345678000195 venceu em 20/12/2026 09:00. A sincronização ficará parada até a troca do certificado.',
    );
  });

  it('ignores certificates valid for more than 30 days', async () => {
    await createCertificate(db, tenantId, { validTo: new Date('2027-06-01T00:00:00Z') });
    expect(await runCertExpiryCheck(deps)).toEqual({ created: 0 });
  });

  it('the job runs the check at most once per hour', async () => {
    await createCertificate(db, tenantId, { validTo: new Date('2026-12-20T12:00:00Z') });
    const job = createCertExpiryJob();
    expect(job.name).toBe('xml-manager.cert-expiry');
    await job.run(deps, 'w1');
    await db.delete(notifications);
    clock.advanceMinutes(30);
    await job.run(deps, 'w1');
    expect(await rows()).toHaveLength(0);
    clock.advanceMinutes(31);
    await job.run(deps, 'w1');
    expect(await rows()).toHaveLength(1);
  });
});
