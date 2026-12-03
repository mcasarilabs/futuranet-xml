import type { Clock } from '../../../shared/clock.js';
import type { AppConfig } from '../../../shared/config/env.js';
import type { Database } from '../../../shared/db/client.js';
import { AppError } from '../../../shared/http/errors.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { SyncEvent, SyncState } from '../domain/sync-state.js';
import { InvalidTransitionError } from '../domain/sync-state-machine.js';
import { RecoveryQueueRepo } from '../infra/recovery-queue-repo.js';
import { SyncStateRepo } from '../infra/sync-state-repo.js';
import { applySyncEvent, toSyncConfig } from './sync-effects.js';

type Scope = { tenantId: string; companyId: string };

/** Admin actions on a company's sync state (design §8). Routes arrive in M4. */
export class CompanySyncAdminService {
  constructor(private readonly deps: { db: Database; clock: Clock; config: AppConfig }) {}

  /** Resume from PAUSED_AUTH / PAUSED_AUDIT (never from GAP_TOO_LARGE, which needs a decision). */
  async resume(tenantId: string, companyId: string): Promise<SyncState> {
    return this.run({ tenantId, companyId }, { kind: 'ADMIN_RESUME' }, async (_tx, state) => {
      if (state.status === 'PAUSED_AUDIT' && state.pauseReason === 'GAP_TOO_LARGE') {
        throw new AppError('CONFLICT', msg('syncAdmin.gapTooLargeNeedsDecision'), 409);
      }
    });
  }

  /**
   * One transaction: lock the row (this is also the tenant ownership check, 404 otherwise), run
   * `guard`, apply the event and persist. Pending queue items turn an ACTIVE result into
   * RECOVERING_GAPS, because the pure state machine cannot see the queue.
   */
  private async run(
    scope: Scope,
    event: SyncEvent,
    guard: (tx: Database, state: SyncState) => Promise<void>,
  ): Promise<SyncState> {
    const { db, clock, config } = this.deps;
    return db.transaction(async (tx) => {
      const state = await new SyncStateRepo(tx).getForUpdate(scope.tenantId, scope.companyId);
      await guard(tx, state);
      let result;
      try {
        result = await applySyncEvent(tx, scope, event, clock.now(), toSyncConfig(config));
      } catch (error) {
        if (error instanceof InvalidTransitionError) {
          throw new AppError('CONFLICT', msg('syncAdmin.invalidStatus'), 409);
        }
        throw error;
      }
      let next = result.state;
      if (
        next.status === 'ACTIVE' &&
        (await new RecoveryQueueRepo(tx).countPending(scope.tenantId, scope.companyId, null)) > 0
      ) {
        next = { ...next, status: 'RECOVERING_GAPS' };
        await new SyncStateRepo(tx).save(scope.tenantId, next, clock.now());
      }
      return next;
    });
  }
}
