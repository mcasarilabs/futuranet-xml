import type { EventResultClass } from './cstat.js';

export type SyncStatus =
  | 'ACTIVE'
  | 'WAITING_WINDOW'
  | 'LOCKED_656'
  | 'RECOVERING_GAPS'
  | 'BACKOFF'
  | 'PAUSED_AUTH'
  | 'PAUSED_AUDIT'
  | 'DISABLED';

/** Per-CNPJ synchronization state (one xm_sync_state row). */
export interface SyncState {
  companyId: string;
  status: SyncStatus;
  localUltNsu: number;
  maxNsu: number | null;
  distNotBefore: Date | null;
  lockedUntil: Date | null;
  backoffUntil: Date | null;
  backoffAttempts: number;
  recoveryTargetNsu: number | null;
  resumeStatus: SyncStatus | null;
  pauseReason: string | null;
  lastCStat: string | null;
  lastXMotivo: string | null;
}

export interface SyncConfig {
  lockMinutes: number;
  windowMinutes: number;
  maxGapEnqueue: number;
}

export type SyncEvent =
  | {
      kind: 'DIST_RESPONSE';
      cStat: string;
      xMotivo: string;
      ultNsu: number | null;
      maxNsu: number | null;
      docCount: number;
    }
  | {
      kind: 'POINT_RESPONSE';
      queryType: 'CONS_NSU' | 'CONS_CH_NFE';
      cStat: string;
      xMotivo: string;
    }
  | { kind: 'EVENT_RESPONSE'; resultClass: EventResultClass; cStat: string; xMotivo: string }
  | { kind: 'TRANSPORT_ERROR'; message: string }
  /** Lock / backoff / window expiry evaluation. */
  | { kind: 'TICK' }
  /** No PENDING items <= recoveryTargetNsu. */
  | { kind: 'RECOVERY_COMPLETE' }
  | { kind: 'ADMIN_RESUME' }
  | { kind: 'ADMIN_RESYNC'; ultNsu: number }
  | { kind: 'ADMIN_ACCEPT_LARGE_GAP' };

export type NotificationKind =
  | 'CERT_EXPIRING_30'
  | 'CERT_EXPIRING_15'
  | 'CERT_EXPIRING_7'
  | 'CERT_EXPIRED'
  | 'SYNC_PAUSED_AUTH'
  | 'SYNC_AUDIT_589'
  | 'SYNC_REQUEST_INVALID'
  | 'SYNC_GAP_TOO_LARGE'
  | 'SEFAZ_UNAVAILABLE'
  | 'SYNC_MANUAL_RESYNC';

export type Effect =
  | { kind: 'ENQUEUE_GAP'; fromNsu: number; toNsu: number }
  | { kind: 'DISCARD_PENDING_UP_TO'; nsu: number }
  | { kind: 'NOTIFY'; notification: NotificationKind; params?: Record<string, string | number> }
  /** The caller should run the next distNSU cycle immediately. */
  | { kind: 'CONTINUE_DIST' };

export interface TransitionResult {
  state: SyncState;
  effects: Effect[];
}
