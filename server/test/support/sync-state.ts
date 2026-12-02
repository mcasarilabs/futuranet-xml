import type {
  SyncConfig,
  SyncEvent,
  SyncState,
} from '../../src/modules/xml-manager/domain/sync-state.js';

export const NOW = new Date('2026-11-27T12:00:00.000Z');

export const SYNC_CFG: SyncConfig = { lockMinutes: 65, windowMinutes: 65, maxGapEnqueue: 5000 };

/** A point in time relative to NOW. */
export function plusMin(min: number): Date {
  return new Date(NOW.getTime() + min * 60_000);
}

export function baseState(o: Partial<SyncState> = {}): SyncState {
  return {
    companyId: 'c1',
    status: 'ACTIVE',
    localUltNsu: 100,
    maxNsu: null,
    distNotBefore: null,
    lockedUntil: null,
    backoffUntil: null,
    backoffAttempts: 0,
    recoveryTargetNsu: null,
    resumeStatus: null,
    pauseReason: null,
    lastCStat: null,
    lastXMotivo: null,
    ...o,
  };
}

export function distEvent(
  cStat: string,
  ultNsu: number | null,
  maxNsu: number | null,
  docCount = 0,
): Extract<SyncEvent, { kind: 'DIST_RESPONSE' }> {
  return { kind: 'DIST_RESPONSE', cStat, xMotivo: `motivo ${cStat}`, ultNsu, maxNsu, docCount };
}
