import type { JobDefinition, ModuleDeps } from '../../../shared/module.js';
import {
  type ServicesFor,
  type XmlManagerServices,
  buildXmlManagerServices,
} from '../application/services.js';
import { SyncStateRepo } from '../infra/sync-state-repo.js';
import { createCertExpiryJob } from './cert-expiry-job.js';
import { createCienciaJob } from './ciencia-job.js';
import { createDistSyncJob } from './dist-sync-job.js';
import { createGapRecoveryJob } from './gap-recovery-job.js';
import { createLockExpiryJob } from './lock-expiry-job.js';

/** Jobs in execution order: expire locks, recover gaps, then sync, then ciência. */
export function createXmlManagerJobs(servicesFor: ServicesFor): JobDefinition[] {
  return [
    createLockExpiryJob(),
    createGapRecoveryJob(servicesFor),
    createDistSyncJob(servicesFor),
    createCienciaJob(servicesFor),
    createCertExpiryJob(),
  ];
}

const servicesCache = new WeakMap<ModuleDeps, XmlManagerServices>();

/** Real services, built once per deps object. */
export const defaultServicesFor: ServicesFor = (deps) => {
  let services = servicesCache.get(deps);
  if (!services) {
    services = buildXmlManagerServices(deps);
    servicesCache.set(deps, services);
  }
  return services;
};

/** Built once so job throttle state survives between ticks. */
const defaultJobs = createXmlManagerJobs(defaultServicesFor);

/** One worker tick: sync-state rows are created for new companies, then each job runs in order. */
export async function runWorkerTick(
  deps: ModuleDeps,
  workerId: string,
  jobs: readonly JobDefinition[] = defaultJobs,
): Promise<void> {
  try {
    await new SyncStateRepo(deps.db).ensureForAllCompanies(deps.clock.now());
  } catch (err) {
    deps.logger.error({ err, job: 'ensure-sync-state' }, 'job failed');
  }
  for (const job of jobs) {
    try {
      await job.run(deps, workerId);
    } catch (err) {
      deps.logger.error({ err, job: job.name }, 'job failed');
    }
  }
}

export const xmlManagerWorkerJob: JobDefinition = {
  name: 'xml-manager.tick',
  run: (deps, workerId) => runWorkerTick(deps, workerId),
};
