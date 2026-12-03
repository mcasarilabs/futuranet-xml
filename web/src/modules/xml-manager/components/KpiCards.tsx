import clsx from 'clsx';
import { Line, LineChart } from 'recharts';
import type { DailyPoint, DashboardKpis } from '../../../shared/api/types';
import {
  formatInteger,
  formatMoney,
  formatPercent,
  formatSignedPercent,
} from '../../../shared/format';
import { t } from '../../../shared/messages';
import { Badge } from '../../../shared/ui/Badge';
import { Card } from '../../../shared/ui/Card';
import { useNow } from '../../../shared/use-now';

function healthDot(rate: number): string {
  if (rate >= 0.99) return 'bg-emerald-500';
  if (rate >= 0.9) return 'bg-amber-500';
  return 'bg-red-500';
}

export function KpiCards({ kpis, daily }: { kpis: DashboardKpis; daily: DailyPoint[] }) {
  const now = useNow(true, 30_000);
  const { received, totalValue, recoveryPending, sefaz } = kpis;
  const rate = sefaz.successRate24h;
  let lastRead = t('dashboard.kpi.noReads');
  if (sefaz.lastCompletedAt) {
    const minutes = Math.floor((now - Date.parse(sefaz.lastCompletedAt)) / 60_000);
    lastRead =
      minutes < 1 ? t('dashboard.kpi.lastReadNow') : t('dashboard.kpi.lastRead', { minutes });
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
      <Card title={t('dashboard.kpi.received')}>
        <div className="flex items-end justify-between gap-2">
          <p className="text-3xl font-bold text-slate-900">{formatInteger(received.count)}</p>
          <div aria-hidden="true">
            <LineChart
              width={96}
              height={32}
              data={daily.map((p) => ({ total: p.procNfe + p.others }))}
            >
              <Line dataKey="total" stroke="#10B981" dot={false} isAnimationActive={false} />
            </LineChart>
          </div>
        </div>
        {received.changePct === null ? null : (
          <Badge variant={received.changePct >= 0 ? 'success' : 'danger'} className="mt-2">
            {t('dashboard.kpi.receivedChange', { value: formatSignedPercent(received.changePct) })}
          </Badge>
        )}
      </Card>
      <Card title={t('dashboard.kpi.totalValue')}>
        <p className="text-3xl font-bold text-slate-900">{formatMoney(totalValue.amount)}</p>
        <p className="mt-2 text-sm text-slate-600">{t('dashboard.kpi.totalValueCaption')}</p>
      </Card>
      <Card title={t('dashboard.kpi.recovery')}>
        <Badge variant="warning">
          {t('dashboard.kpi.recoveryPending', { count: recoveryPending })}
        </Badge>
        <p className="mt-2 text-sm text-slate-600">
          {recoveryPending > 0
            ? t('dashboard.kpi.recoveryActive')
            : t('dashboard.kpi.recoveryNone')}
        </p>
      </Card>
      <Card title={t('dashboard.kpi.sync')}>
        <div className="flex items-center gap-2">
          <p className="text-3xl font-bold text-slate-900">
            {rate === null ? t('common.dash') : formatPercent(rate)}
          </p>
          {rate === null ? null : (
            <span
              aria-hidden="true"
              className={clsx('h-2.5 w-2.5 rounded-full', healthDot(rate))}
            />
          )}
        </div>
        <p className="mt-2 text-sm text-slate-600">{lastRead}</p>
      </Card>
    </div>
  );
}
