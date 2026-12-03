import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppConfig } from '../../src/shared/config/env.js';
import type { Database } from '../../src/shared/db/client.js';
import type { ModuleDeps } from '../../src/shared/module.js';
import type { SyncStatus } from '../../src/modules/xml-manager/domain/sync-state.js';
import {
  buildXmlManagerServices,
  type XmlManagerServices,
} from '../../src/modules/xml-manager/application/services.js';
import type { GapRecoveryService } from '../../src/modules/xml-manager/application/gap-recovery-service.js';
import type { SefazGateway } from '../../src/modules/xml-manager/application/sefaz-gateway.js';
import { RecoveryQueueRepo } from '../../src/modules/xml-manager/infra/recovery-queue-repo.js';
import { FsXmlStorage } from '../../src/modules/xml-manager/infra/xml-storage.js';
import {
  createXmlManagerJobs,
  runWorkerTick,
} from '../../src/modules/xml-manager/jobs/scheduler.js';
import { testConfig, testDeps } from './db.js';
import { FakeClock } from './fake-clock.js';
import { FakeSefazTransport } from './fake-sefaz-transport.js';
import { createCompany, createSyncedCompany, createTenant } from './factories.js';

export interface XmHarness {
  db: Database;
  deps: ModuleDeps;
  clock: FakeClock;
  config: AppConfig;
  transport: FakeSefazTransport;
  services: XmlManagerServices;
  gateway: SefazGateway;
  gapRecovery: GapRecoveryService;
  /** One worker tick: ensureForAllCompanies, then every xml-manager job in order (M2-T39). */
  tick(workerId?: string): Promise<void>;
}

/** Real services on the test database, a FakeClock and a FakeSefazTransport. Call after resetDb(). */
export function createXmHarness(
  opts: { start?: Date; config?: Partial<AppConfig> } = {},
): XmHarness {
  const clock = opts.start ? new FakeClock(opts.start) : new FakeClock();
  const config = testConfig(opts.config);
  const deps = testDeps({ clock, config });
  const transport = new FakeSefazTransport();
  const services = buildXmlManagerServices(deps, {
    transport,
    storage: new FsXmlStorage(mkdtempSync(join(tmpdir(), 'gx-xm-'))),
  });
  const jobs = createXmlManagerJobs(() => services);
  return {
    db: deps.db,
    deps,
    clock,
    config,
    transport,
    services,
    gateway: services.gateway,
    gapRecovery: services.gapRecovery,
    tick: (workerId = 'worker-1') => runWorkerTick(deps, workerId, jobs),
  };
}

/** Tenant + company (no sync state row: the worker tick creates it from `initialUltNsu`). Defaults to manual ciência so no ciência call interleaves with scripted consNSU replies. */
export async function seedCompany(
  h: XmHarness,
  opts: { initialUltNsu?: number; manualCiencia?: boolean } = {},
): Promise<{ tenantId: string; companyId: string; cnpj: string }> {
  const tenant = await createTenant(h.db, { manualCiencia: opts.manualCiencia ?? true });
  const company = await createCompany(h.db, tenant.id, {
    initialUltNsu: opts.initialUltNsu ?? 0,
  });
  return { tenantId: tenant.id, companyId: company.id, cnpj: company.cnpj };
}

/** A company with a sync state row and PENDING recovery items. */
export async function seedRecovering(
  h: XmHarness,
  opts: {
    localUltNsu: number;
    target: number | null;
    pending: number[];
    status?: SyncStatus;
    lockedUntil?: Date | null;
    pauseReason?: string | null;
  },
): Promise<{ tenantId: string; companyId: string; cnpj: string }> {
  const c = await createSyncedCompany(h.db, {
    tenant: { manualCiencia: true },
    // initialUltNsu = localUltNsu: ensureForAllCompanies (M2-T20) copies it into local_ult_nsu while no SEFAZ request exists
    company: { initialUltNsu: opts.localUltNsu },
    state: {
      status: opts.status ?? 'RECOVERING_GAPS',
      localUltNsu: opts.localUltNsu,
      recoveryTargetNsu: opts.target,
      lockedUntil: opts.lockedUntil ?? null,
      pauseReason: opts.pauseReason ?? null,
    },
  });
  const queue = new RecoveryQueueRepo(h.db);
  for (const nsu of opts.pending)
    await queue.enqueueRange(c.tenantId, c.companyId, nsu, nsu, h.clock.now());
  return { tenantId: c.tenantId, companyId: c.companyId, cnpj: c.cnpj };
}
