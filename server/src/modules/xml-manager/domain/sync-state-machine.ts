import { classifyDistCStat } from './cstat.js';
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
