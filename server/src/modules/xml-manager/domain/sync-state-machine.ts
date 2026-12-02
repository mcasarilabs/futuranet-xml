import { classifyDistCStat } from './cstat.js';
import { planGap } from './gap.js';
import type {
  Effect,
  SyncConfig,
  SyncEvent,
  SyncState,
  SyncStatus,
  TransitionResult,
} from './sync-state.js';

/** An event that is not allowed from the current status (e.g. resuming an ACTIVE company). */
export class InvalidTransitionError extends Error {
  override name = 'InvalidTransitionError';

  constructor(
    readonly from: SyncStatus,
    readonly event: SyncEvent['kind'],
  ) {
    super(`invalid transition ${event} from ${from}`);
  }
}

function addMinutes(base: Date, minutes: number): Date {
  return new Date(base.getTime() + minutes * 60_000);
}

type DistEvent = Extract<SyncEvent, { kind: 'DIST_RESPONSE' }>;

function onDist(
  state: SyncState,
  event: DistEvent,
  now: Date,
  config: SyncConfig,
): TransitionResult {
  const cls = classifyDistCStat(event.cStat);
  const common: SyncState = {
    ...state,
    lastCStat: event.cStat,
    lastXMotivo: event.xMotivo,
    maxNsu: event.maxNsu ?? state.maxNsu,
    localUltNsu: Math.max(state.localUltNsu, event.ultNsu ?? state.localUltNsu),
  };

  switch (cls) {
    case 'DOCS_FOUND':
    case 'NO_DOCS': {
      const done: SyncState = { ...common, backoffAttempts: 0, resumeStatus: null };
      const hasMore =
        cls === 'DOCS_FOUND' &&
        event.ultNsu !== null &&
        event.maxNsu !== null &&
        event.ultNsu < event.maxNsu;
      if (hasMore) {
        // Rule 2: keep paginating immediately.
        return {
          state: { ...done, status: 'ACTIVE', distNotBefore: null },
          effects: [{ kind: 'CONTINUE_DIST' }],
        };
      }
      // Rule 1: nothing more to fetch → wait out the window.
      return {
        state: {
          ...done,
          status: 'WAITING_WINDOW',
          distNotBefore: addMinutes(now, config.windowMinutes),
        },
        effects: [],
      };
    }
    case 'IMPROPER_CONSUMPTION': {
      // Rule 3: block ALL requests for lockMinutes. The ultNSU of a 656 is only SEFAZ's pointer:
      // local NSU never moves here; the missing range is recovered through the queue.
      const locked: SyncState = {
        ...common,
        localUltNsu: state.localUltNsu,
        lockedUntil: addMinutes(now, config.lockMinutes),
      };
      const plan = planGap(state.localUltNsu, event.ultNsu, config.maxGapEnqueue);
      if (plan.kind === 'NONE') {
        return { state: { ...locked, status: 'LOCKED_656' }, effects: [] };
      }
      const recoveryTargetNsu = Math.max(state.recoveryTargetNsu ?? 0, plan.toNsu);
      if (plan.kind === 'ENQUEUE') {
        return {
          state: { ...locked, status: 'LOCKED_656', recoveryTargetNsu },
          effects: [{ kind: 'ENQUEUE_GAP', fromNsu: plan.fromNsu, toNsu: plan.toNsu }],
        };
      }
      return {
        state: {
          ...locked,
          status: 'PAUSED_AUDIT',
          pauseReason: 'GAP_TOO_LARGE',
          recoveryTargetNsu,
        },
        effects: [
          {
            kind: 'NOTIFY',
            notification: 'SYNC_GAP_TOO_LARGE',
            params: {
              fromNsu: plan.fromNsu,
              toNsu: plan.toNsu,
              count: plan.toNsu - plan.fromNsu + 1,
            },
          },
        ],
      };
    }
    default:
      // Other classes are handled by later tasks.
      return { state, effects: [] };
  }
}

/**
 * The per-CNPJ synchronization state machine (design §6.1). Pure: returns a new state and the
 * effects the caller must apply in the same transaction; never touches the input.
 */
export function transition(
  state: SyncState,
  event: SyncEvent,
  now: Date,
  config: SyncConfig,
): TransitionResult {
  switch (event.kind) {
    case 'DIST_RESPONSE':
      return onDist(state, event, now, config);
    default:
      return { state, effects: [] satisfies Effect[] };
  }
}
