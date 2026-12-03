import type { JobDefinition } from '../../../shared/module.js';
import { applySyncEvent, toSyncConfig } from '../application/sync-effects.js';
import { SyncStateRepo } from '../infra/sync-state-repo.js';

/** Cross-tenant scheduler job (CLAUDE.md §2.6): expires locks, backoffs and request windows. */
export function createLockExpiryJob(): JobDefinition {
  return {
    name: 'xml-manager.lock-expiry',
    async run(deps) {
      const now = deps.clock.now();
      const cfg = toSyncConfig(deps.config);
      const candidates = await new SyncStateRepo(deps.db).listTickCandidates(now);
      for (const candidate of candidates) {
        try {
          await deps.db.transaction((tx) =>
            applySyncEvent(tx, candidate, { kind: 'TICK' }, now, cfg),
          );
        } catch (err) {
          deps.logger.error({ err, companyId: candidate.companyId }, 'lock-expiry failed');
        }
      }
    },
  };
}
