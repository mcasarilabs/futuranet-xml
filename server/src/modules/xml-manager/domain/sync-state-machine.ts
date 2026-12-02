import { backoffDelayMs } from './backoff.js';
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

/**
 * Failure backoff: min(5 min · 2^attempts, 60 min). Remembers the status to resume once the
 * backoff expires; a SEFAZ_UNAVAILABLE notification is raised at exactly 3 attempts.
 */
export function enterBackoff(state: SyncState, now: Date): TransitionResult {
  const attempts = state.backoffAttempts + 1;
  return {
    state: {
      ...state,
      status: 'BACKOFF',
      backoffAttempts: attempts,
      backoffUntil: new Date(now.getTime() + backoffDelayMs(state.backoffAttempts)),
      resumeStatus: state.status === 'BACKOFF' ? state.resumeStatus : state.status,
    },
    effects:
      attempts === 3
        ? [{ kind: 'NOTIFY', notification: 'SEFAZ_UNAVAILABLE' } satisfies Effect]
        : [],
  };
}

/** Certificate/authentication rejection: pause until an admin fixes the certificate and resumes. */
export function pauseAuth(state: SyncState, cStat: string, xMotivo: string): TransitionResult {
  return {
    state: {
      ...state,
      status: 'PAUSED_AUTH',
      pauseReason: `CERT_ERROR_${cStat}`,
      lastCStat: cStat,
      lastXMotivo: xMotivo,
    },
    effects: [{ kind: 'NOTIFY', notification: 'SYNC_PAUSED_AUTH', params: { cStat } }],
  };
}

/** SEFAZ rejected our request as malformed (our bug): pause for audit, never retry automatically. */
export function pauseInvalid(state: SyncState, cStat: string, xMotivo: string): TransitionResult {
  return {
    state: {
      ...state,
      status: 'PAUSED_AUDIT',
      pauseReason: `REQUEST_INVALID_${cStat}`,
      lastCStat: cStat,
      lastXMotivo: xMotivo,
    },
    effects: [{ kind: 'NOTIFY', notification: 'SYNC_REQUEST_INVALID', params: { cStat } }],
  };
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
    case 'NSU_AHEAD':
      // 589: our NSU is ahead of the Ambiente Nacional. Local NSU stays; an admin must review.
      return {
        state: {
          ...state,
          status: 'PAUSED_AUDIT',
          pauseReason: 'AUDIT_589',
          maxNsu: event.maxNsu ?? state.maxNsu,
          lastCStat: event.cStat,
          lastXMotivo: event.xMotivo,
        },
        effects: [
          { kind: 'NOTIFY', notification: 'SYNC_AUDIT_589', params: { cStat: event.cStat } },
        ],
      };
    case 'AUTH_ERROR':
      return pauseAuth(state, event.cStat, event.xMotivo);
    case 'REQUEST_INVALID':
      return pauseInvalid(state, event.cStat, event.xMotivo);
    case 'SERVICE_UNAVAILABLE':
    case 'UNKNOWN':
    case 'DOCUMENT_REJECTED':
      // Never a blind retry loop (CLAUDE.md §4.7): back off, leave the NSUs alone.
      return enterBackoff({ ...state, lastCStat: event.cStat, lastXMotivo: event.xMotivo }, now);
  }
}

/** Rule 3 for any service: block ALL requests for lockMinutes (no gap planning). */
function lockAll(
  state: SyncState,
  cStat: string,
  xMotivo: string,
  now: Date,
  config: SyncConfig,
): TransitionResult {
  return {
    state: {
      ...state,
      status: 'LOCKED_656',
      lockedUntil: addMinutes(now, config.lockMinutes),
      lastCStat: cStat,
      lastXMotivo: xMotivo,
    },
    effects: [],
  };
}

type PointEvent = Extract<SyncEvent, { kind: 'POINT_RESPONSE' }>;

/** consNSU / consChNFe: only lock, availability and auth/validity errors affect the company. */
function onPoint(
  state: SyncState,
  event: PointEvent,
  now: Date,
  config: SyncConfig,
): TransitionResult {
  switch (classifyDistCStat(event.cStat)) {
    case 'IMPROPER_CONSUMPTION':
      return lockAll(state, event.cStat, event.xMotivo, now, config);
    case 'SERVICE_UNAVAILABLE':
    case 'UNKNOWN':
      return enterBackoff({ ...state, lastCStat: event.cStat, lastXMotivo: event.xMotivo }, now);
    case 'AUTH_ERROR':
      return pauseAuth(state, event.cStat, event.xMotivo);
    case 'REQUEST_INVALID':
      return pauseInvalid(state, event.cStat, event.xMotivo);
    default:
      // Found / not found / document-level rejection / 589: a failed lookup, not a company state.
      return { state, effects: [] };
  }
}

type EventResponse = Extract<SyncEvent, { kind: 'EVENT_RESPONSE' }>;

/** Ciência results: 656 locks (conservative Rule 3), auth errors pause; the rest is per-event. */
function onEvent(
  state: SyncState,
  event: EventResponse,
  now: Date,
  config: SyncConfig,
): TransitionResult {
  switch (event.resultClass) {
    case 'IMPROPER_CONSUMPTION':
      return lockAll(state, event.cStat, event.xMotivo, now, config);
    case 'AUTH_ERROR':
      return pauseAuth(state, event.cStat, event.xMotivo);
    default:
      return { state, effects: [] };
  }
}

function isDue(at: Date | null, now: Date): boolean {
  return at !== null && at.getTime() <= now.getTime();
}

/**
 * Expiry evaluation. A lock/backoff/window that has passed moves the company on; everything else
 * (including PAUSED_AUDIT after GAP_TOO_LARGE) waits for an admin action.
 */
function onTick(state: SyncState, now: Date): TransitionResult {
  const afterLock = state.recoveryTargetNsu !== null ? 'RECOVERING_GAPS' : 'ACTIVE';
  if (state.status === 'LOCKED_656' && isDue(state.lockedUntil, now)) {
    return { state: { ...state, status: afterLock, lockedUntil: null }, effects: [] };
  }
  if (state.status === 'BACKOFF' && isDue(state.backoffUntil, now)) {
    return {
      state: {
        ...state,
        status: state.resumeStatus ?? afterLock,
        resumeStatus: null,
        backoffUntil: null,
      },
      effects: [],
    };
  }
  if (state.status === 'WAITING_WINDOW' && isDue(state.distNotBefore, now)) {
    return { state: { ...state, status: 'ACTIVE', distNotBefore: null }, effects: [] };
  }
  return { state, effects: [] };
}

/** Driven by M3: every NSU up to the target is resolved, so local NSU may jump to the target. */
function onRecoveryComplete(state: SyncState): TransitionResult {
  if (state.status !== 'RECOVERING_GAPS') return { state, effects: [] };
  return {
    state: {
      ...state,
      status: 'ACTIVE',
      localUltNsu: Math.max(state.localUltNsu, state.recoveryTargetNsu ?? state.localUltNsu),
      recoveryTargetNsu: null,
    },
    effects: [],
  };
}

function lockRunning(state: SyncState, now: Date): boolean {
  return state.lockedUntil !== null && state.lockedUntil.getTime() > now.getTime();
}

type AdminEvent = Extract<
  SyncEvent,
  { kind: 'ADMIN_RESUME' | 'ADMIN_RESYNC' | 'ADMIN_ACCEPT_LARGE_GAP' }
>;

/**
 * Admin actions (design §8). A running SEFAZ lock is always respected: resuming never sends
 * anything before locked_until. Invalid source states throw InvalidTransitionError.
 */
function onAdmin(state: SyncState, event: AdminEvent, now: Date): TransitionResult {
  const locked = lockRunning(state, now);
  switch (event.kind) {
    case 'ADMIN_RESUME': {
      const resumable =
        state.status === 'PAUSED_AUTH' ||
        // GAP_TOO_LARGE needs an explicit decision: resuming would silently skip the gap.
        (state.status === 'PAUSED_AUDIT' && state.pauseReason !== 'GAP_TOO_LARGE');
      if (!resumable) throw new InvalidTransitionError(state.status, event.kind);
      return {
        state: {
          ...state,
          status: locked
            ? 'LOCKED_656'
            : state.recoveryTargetNsu !== null
              ? 'RECOVERING_GAPS'
              : 'ACTIVE',
          lockedUntil: locked ? state.lockedUntil : null,
          pauseReason: null,
          backoffAttempts: 0,
        },
        effects: [],
      };
    }
    case 'ADMIN_RESYNC': {
      if (state.status !== 'PAUSED_AUDIT')
        throw new InvalidTransitionError(state.status, event.kind);
      return {
        state: {
          ...state,
          status: locked ? 'LOCKED_656' : 'ACTIVE',
          lockedUntil: locked ? state.lockedUntil : null,
          localUltNsu: event.ultNsu,
          recoveryTargetNsu: null,
          pauseReason: null,
          distNotBefore: null,
        },
        effects: [{ kind: 'DISCARD_PENDING_UP_TO', nsu: event.ultNsu }],
      };
    }
    case 'ADMIN_ACCEPT_LARGE_GAP': {
      if (
        state.status !== 'PAUSED_AUDIT' ||
        state.pauseReason !== 'GAP_TOO_LARGE' ||
        state.recoveryTargetNsu === null
      ) {
        throw new InvalidTransitionError(state.status, event.kind);
      }
      return {
        state: {
          ...state,
          status: locked ? 'LOCKED_656' : 'RECOVERING_GAPS',
          lockedUntil: locked ? state.lockedUntil : null,
          pauseReason: null,
        },
        effects: [
          { kind: 'ENQUEUE_GAP', fromNsu: state.localUltNsu + 1, toNsu: state.recoveryTargetNsu },
        ],
      };
    }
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
    case 'POINT_RESPONSE':
      return onPoint(state, event, now, config);
    case 'EVENT_RESPONSE':
      return onEvent(state, event, now, config);
    case 'TRANSPORT_ERROR':
      return enterBackoff(state, now);
    case 'TICK':
      return onTick(state, now);
    case 'RECOVERY_COMPLETE':
      return onRecoveryComplete(state);
    case 'ADMIN_RESUME':
    case 'ADMIN_RESYNC':
    case 'ADMIN_ACCEPT_LARGE_GAP':
      return onAdmin(state, event, now);
  }
}
