import type { JobDefinition } from '../../../shared/module.js';
import type { ServicesFor } from '../application/services.js';
import { SyncStateRepo } from '../infra/sync-state-repo.js';

export const MAX_RECOVERY_COMPANIES_PER_TICK = 10;

/** Cross-tenant scheduler job (CLAUDE.md §2.6): recovers NSU gaps one company at a time under a lease. */
export function createGapRecoveryJob(servicesFor: ServicesFor): JobDefinition {
  return {
    name: 'xml-manager.gap-recovery',
    async run(deps, workerId) {
      const services = servicesFor(deps);
      const repo = new SyncStateRepo(deps.db);
      const done: string[] = [];
      for (let i = 0; i < MAX_RECOVERY_COMPANIES_PER_TICK; i++) {
        const claim = await repo.claimForRecovery(workerId, deps.clock.now(), 90_000, done);
        if (!claim) break;
        done.push(claim.companyId);
        try {
          await services.gapRecovery.runForCompany(claim.companyId, workerId);
        } catch (err) {
          deps.logger.error({ err, companyId: claim.companyId }, 'gap-recovery failed');
        } finally {
          await repo.releaseLease(claim.companyId, workerId);
        }
      }
    },
  };
}
