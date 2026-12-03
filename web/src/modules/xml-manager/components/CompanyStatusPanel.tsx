import clsx from 'clsx';
import type { DashboardCompanyRow, DashboardEvent } from '../../../shared/api/types';
import { formatTime } from '../../../shared/format';
import { t } from '../../../shared/messages';
import { companyShortLabel } from '../../../shared/selection/company-label';
import type { BadgeVariant } from '../../../shared/ui/Badge';
import { Card } from '../../../shared/ui/Card';
import { useNow } from '../../../shared/use-now';
import { syncStatusPresentation } from './sync-status';

const DOT: Record<BadgeVariant, string> = {
  success: 'bg-emerald-500',
  info: 'bg-sky-500',
  warning: 'bg-amber-500',
  danger: 'bg-red-500',
  neutral: 'bg-slate-400',
};

export function eventLabel(e: Pick<DashboardEvent, 'queryType'>): string {
  switch (e.queryType) {
    case 'DIST_NSU':
      return t('dashboard.event.distNsu');
    case 'CONS_NSU':
      return t('dashboard.event.consNsu');
    case 'CONS_CH_NFE':
      return t('dashboard.event.consChNfe');
    case 'EVENT_CIENCIA':
      return t('dashboard.event.eventCiencia');
  }
}

export function CompanyStatusPanel(props: {
  rows: DashboardCompanyRow[];
  events: DashboardEvent[];
  selectedId: string | null;
  onSelect(companyId: string): void;
}) {
  const ticking = props.rows.some((r) =>
    ['LOCKED_656', 'WAITING_WINDOW', 'BACKOFF'].includes(r.status),
  );
  const now = useNow(ticking);
  return (
    <Card title={t('dashboard.status.title')}>
      {props.rows.length === 0 ? (
        <p className="text-sm text-slate-600">{t('dashboard.status.empty')}</p>
      ) : (
        <ul className="space-y-1">
          {props.rows.map((row) => {
            const { label, variant } = syncStatusPresentation(row, now);
            const synced =
              row.status === 'ACTIVE' && row.lastSuccessAt
                ? ` • ${t('dashboard.status.synced', { time: formatTime(row.lastSuccessAt) })}`
                : '';
            return (
              <li key={row.companyId}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={props.selectedId === row.companyId}
                  onClick={() => props.onSelect(row.companyId)}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-50"
                >
                  <span
                    aria-hidden="true"
                    className={clsx('h-2.5 w-2.5 rounded-full', DOT[variant])}
                  />
                  {t('dashboard.status.row', { company: companyShortLabel(row), status: label })}
                  {synced}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {props.events.length > 0 ? (
        <ul className="mt-3 space-y-1 border-t border-card-border pt-3">
          {props.events.slice(0, 3).map((event, i) => (
            <li key={`${event.at}-${i}`} className="flex items-center gap-2 text-sm text-slate-600">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-slate-400" />
              {`${eventLabel(event)} • ${formatTime(event.at)}`}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
