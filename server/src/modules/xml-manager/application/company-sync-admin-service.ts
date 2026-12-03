import type { Clock } from '../../../shared/clock.js';
import type { AppConfig } from '../../../shared/config/env.js';
import type { Database } from '../../../shared/db/client.js';
import { AppError } from '../../../shared/http/errors.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { SyncEvent, SyncState } from '../domain/sync-state.js';
import { formatNsu } from '../domain/nsu.js';
import { InvalidTransitionError } from '../domain/sync-state-machine.js';
import { RecoveryQueueRepo } from '../infra/recovery-queue-repo.js';
import { SyncStateRepo } from '../infra/sync-state-repo.js';
import { applySyncEffects, applySyncEvent, toSyncConfig } from './sync-effects.js';

type Scope = { tenantId: string; companyId: string };

/** Admin actions on a company's sync state (design §8). Routes arrive in M4. */
export class CompanySyncAdminService {
  constructor(private readonly deps: { db: Database; clock: Clock; config: AppConfig }) {}

  /** Resume from PAUSED_AUTH / PAUSED_AUDIT (never from GAP_TOO_LARGE, which needs a decision). */
  async resume(tenantId: string, companyId: string): Promise<SyncState> {
    return this.run(
      { tenantId, companyId },
      { kind: 'ADMIN_RESUME' },
      async (_tx, state) => {
        if (state.status === 'PAUSED_AUDIT' && state.pauseReason === 'GAP_TOO_LARGE') {
          throw new AppError('CONFLICT', msg('syncAdmin.gapTooLargeNeedsDecision'), 409);
        }
      },
      { recoverPending: true },
    );
  }

  /**
   * Accepts the SEFAZ-side NSU as the new local NSU (only from PAUSED_AUDIT): PENDING recovery
   * items up to it are discarded and an audit notification is written (design §8).
   */
  async resync(tenantId: string, companyId: string, ultNsu: number): Promise<SyncState> {
    if (!Number.isInteger(ultNsu) || ultNsu < 0 || ultNsu > 999_999_999_999_999) {
      throw new AppError('VALIDATION_FAILED', msg('syncAdmin.invalidNsu'), 400);
    }
    const scope = { tenantId, companyId };
    let discarded = 0;
    return this.run(
      scope,
      { kind: 'ADMIN_RESYNC', ultNsu },
      async (tx, state) => {
        if (state.status !== 'PAUSED_AUDIT') {
          throw new AppError('CONFLICT', msg('syncAdmin.invalidStatus'), 409);
        }
        discarded = await new RecoveryQueueRepo(tx).countPending(tenantId, companyId, ultNsu);
      },
      {
        after: async (tx) => {
          await applySyncEffects(
            tx,
            scope,
            [
              {
                kind: 'NOTIFY',
                notification: 'SYNC_MANUAL_RESYNC',
                params: { nsu: formatNsu(ultNsu), discarded },
              },
            ],
            this.deps.clock.now(),
          );
        },
      },
    );
  }

  /** Accepts a GAP_TOO_LARGE pause: the whole gap is enqueued and recovery starts (or waits for the lock). */
  async acceptLargeGap(tenantId: string, companyId: string): Promise<SyncState> {
    return this.run(
      { tenantId, companyId },
      { kind: 'ADMIN_ACCEPT_LARGE_GAP' },
      async (_tx, state) => {
        if (
          state.status !== 'PAUSED_AUDIT' ||
          state.pauseReason !== 'GAP_TOO_LARGE' ||
          state.recoveryTargetNsu === null
        ) {
          throw new AppError('CONFLICT', msg('syncAdmin.invalidStatus'), 409);
        }
      },
    );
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
    opts: {
      /** Resume only: pending queue items turn ACTIVE into RECOVERING_GAPS. */
      recoverPending?: boolean;
      after?: (tx: Database, next: SyncState) => Promise<void>;
    } = {},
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
        opts.recoverPending &&
        next.status === 'ACTIVE' &&
        (await new RecoveryQueueRepo(tx).countPending(scope.tenantId, scope.companyId, null)) > 0
      ) {
        next = { ...next, status: 'RECOVERING_GAPS' };
        await new SyncStateRepo(tx).save(scope.tenantId, next, clock.now());
      }
      await opts.after?.(tx, next);
      return next;
    });
  }
}
