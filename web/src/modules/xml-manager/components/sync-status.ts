import type { SyncStateView } from '../../../shared/api/types';
import { formatCountdown } from '../../../shared/format';
import { t } from '../../../shared/messages';
import type { BadgeVariant } from '../../../shared/ui/Badge';

export type SyncTiming = Pick<
  SyncStateView,
  'status' | 'distNotBefore' | 'lockedUntil' | 'backoffUntil'
> & { recovery: { done: number; total: number } };

export interface SyncStatusPresentation {
  label: string;
  variant: BadgeVariant;
  countdownTarget: string | null;
}

export function syncStatusPresentation(s: SyncTiming, nowMs: number): SyncStatusPresentation {
  const countdown = (target: string) => formatCountdown(Date.parse(target) - nowMs);
  switch (s.status) {
    case 'ACTIVE':
      return { label: t('sync.status.active'), variant: 'success', countdownTarget: null };
    case 'WAITING_WINDOW': {
      const label = t('sync.status.waitingWindow');
      return {
        label: s.distNotBefore
          ? t('sync.status.withCountdown', { label, countdown: countdown(s.distNotBefore) })
          : label,
        variant: 'info',
        countdownTarget: s.distNotBefore,
      };
    }
    case 'LOCKED_656': {
      const label = t('sync.status.locked');
      return {
        label: s.lockedUntil
          ? t('sync.status.withCountdown', { label, countdown: countdown(s.lockedUntil) })
          : label,
        variant: 'danger',
        countdownTarget: s.lockedUntil,
      };
    }
    case 'RECOVERING_GAPS':
      return {
        label:
          s.recovery.total > 0
            ? t('sync.status.recoveringProgress', {
                done: s.recovery.done,
                total: s.recovery.total,
              })
            : t('sync.status.recovering'),
        variant: 'warning',
        countdownTarget: null,
      };
    case 'BACKOFF':
      return {
        label: s.backoffUntil
          ? t('sync.status.backoffRetry', { countdown: countdown(s.backoffUntil) })
          : t('sync.status.backoff'),
        variant: 'warning',
        countdownTarget: s.backoffUntil,
      };
    case 'PAUSED_AUTH':
      return { label: t('sync.status.pausedAuth'), variant: 'danger', countdownTarget: null };
    case 'PAUSED_AUDIT':
      return { label: t('sync.status.pausedAudit'), variant: 'danger', countdownTarget: null };
    case 'DISABLED':
      return { label: t('sync.status.disabled'), variant: 'neutral', countdownTarget: null };
  }
}

export function pauseReasonLabel(code: string): string {
  const cert = /^CERT_ERROR_(\d+)$/.exec(code);
  if (cert) return t('pauseReason.certError', { cStat: cert[1]! });
  const invalid = /^REQUEST_INVALID_(\d+)$/.exec(code);
  if (invalid) return t('pauseReason.requestInvalid', { cStat: invalid[1]! });
  if (code === 'AUDIT_589') return t('pauseReason.audit589');
  if (code === 'GAP_TOO_LARGE') return t('pauseReason.gapTooLarge');
  return t('pauseReason.unknown', { code });
}
