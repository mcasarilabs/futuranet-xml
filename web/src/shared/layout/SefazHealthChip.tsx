import clsx from 'clsx';
import type { SefazHealth } from '../api/types';
import { t } from '../messages';

const STYLE = {
  OPERATIONAL: { dot: 'bg-emerald-500', text: 'text-emerald-400', key: 'sefaz.health.operational' },
  UNSTABLE: { dot: 'bg-amber-500', text: 'text-amber-400', key: 'sefaz.health.unstable' },
  UNAVAILABLE: { dot: 'bg-red-500', text: 'text-red-400', key: 'sefaz.health.unavailable' },
  UNKNOWN: { dot: 'bg-slate-400', text: 'text-sidebar-muted', key: 'sefaz.health.unknown' },
} as const;

export function SefazHealthChip({
  health,
  compact = false,
}: {
  health: SefazHealth | null;
  compact?: boolean;
}) {
  const style = STYLE[health ?? 'UNKNOWN'];
  return (
    <div
      role="status"
      className={clsx(
        'rounded-lg border border-white/10 bg-white/5 text-sm',
        compact ? 'flex justify-center p-2' : 'flex items-center gap-2 px-3 py-2',
      )}
    >
      <span
        data-testid="sefaz-health-dot"
        aria-hidden="true"
        className={clsx('h-2.5 w-2.5 shrink-0 rounded-full', style.dot)}
      />
      <span className={compact ? 'sr-only' : undefined}>
        {t('sefaz.health.label')} • <span className={style.text}>{t(style.key)}</span>
      </span>
    </div>
  );
}
