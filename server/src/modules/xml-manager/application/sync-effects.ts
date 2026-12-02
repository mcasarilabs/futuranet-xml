import type { AppConfig } from '../../../shared/config/env.js';
import type { Database } from '../../../shared/db/client.js';
import { notifications } from '../../../shared/db/tables/notifications.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { Effect, SyncConfig, SyncEvent, TransitionResult } from '../domain/sync-state.js';
import { transition } from '../domain/sync-state-machine.js';
import { RecoveryQueueRepo } from '../infra/recovery-queue-repo.js';
import { SyncStateRepo } from '../infra/sync-state-repo.js';

interface Ctx {
  tenantId: string;
  companyId: string;
}

export function toSyncConfig(config: AppConfig): SyncConfig {
  return {
    lockMinutes: config.lockMinutes,
    windowMinutes: config.windowMinutes,
    maxGapEnqueue: config.maxGapEnqueue,
  };
}

/** Applies transition effects in array order on `tx` (same transaction as the state change). */
export async function applySyncEffects(
  tx: Database,
  ctx: Ctx,
  effects: Effect[],
  now: Date,
): Promise<{ continueDist: boolean; enqueued: number; discarded: number }> {
  const queue = new RecoveryQueueRepo(tx);
  let continueDist = false;
  let enqueued = 0;
  let discarded = 0;
  for (const effect of effects) {
    switch (effect.kind) {
      case 'ENQUEUE_GAP':
        enqueued += await queue.enqueueRange(
          ctx.tenantId,
          ctx.companyId,
          effect.fromNsu,
          effect.toNsu,
          now,
        );
        break;
      case 'DISCARD_PENDING_UP_TO':
        discarded += await queue.discardPendingUpTo(ctx.tenantId, ctx.companyId, effect.nsu, now);
        break;
      case 'NOTIFY':
        await tx.insert(notifications).values({
          tenantId: ctx.tenantId,
          companyId: ctx.companyId,
          kind: effect.notification,
          messagePt: msg(`notification.${effect.notification}`, effect.params),
        });
        break;
      case 'CONTINUE_DIST':
        continueDist = true;
        break;
    }
  }
  return { continueDist, enqueued, discarded };
}

/** getForUpdate → transition → save → effects, all on `tx`. InvalidTransitionError propagates. */
export async function applySyncEvent(
  tx: Database,
  ctx: Ctx,
  event: SyncEvent,
  now: Date,
  config: SyncConfig,
  extra: { lastSuccessAt?: Date } = {},
): Promise<TransitionResult & { continueDist: boolean }> {
  const repo = new SyncStateRepo(tx);
  const current = await repo.getForUpdate(ctx.tenantId, ctx.companyId);
  const result = transition(current, event, now, config);
  await repo.save(ctx.tenantId, result.state, now, extra);
  const applied = await applySyncEffects(tx, ctx, result.effects, now);
  return { ...result, continueDist: applied.continueDist };
}
