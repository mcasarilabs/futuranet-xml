import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DailyPoint } from '../../../shared/api/types';
import { t } from '../../../shared/messages';
import { Card } from '../../../shared/ui/Card';

export const CHART_COLORS = { fullNfe: '#10B981', summariesAndEvents: '#6366F1' } as const;

export function toChartData(series: DailyPoint[]) {
  return series.map((p) => ({
    label: p.day.slice(8, 10),
    fullNfe: p.procNfe,
    summariesAndEvents: p.others,
    total: p.procNfe + p.others,
  }));
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-slate-600">
      <span aria-hidden="true" className="h-3 w-3 rounded-sm" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

export function DailyCaptureChart({ series }: { series: DailyPoint[] }) {
  const data = toChartData(series);
  const count = data.reduce((sum, row) => sum + row.total, 0);
  return (
    <Card title={t('dashboard.chart.title')}>
      {count === 0 ? (
        <p className="text-sm text-slate-600">{t('dashboard.chart.empty')}</p>
      ) : (
        <>
          <div className="mb-3 flex gap-4">
            <LegendItem color={CHART_COLORS.fullNfe} label={t('dashboard.chart.fullNfe')} />
            <LegendItem
              color={CHART_COLORS.summariesAndEvents}
              label={t('dashboard.chart.summaries')}
            />
          </div>
          <figure aria-label={t('dashboard.chart.summary', { count })}>
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={data}>
                <CartesianGrid vertical={false} stroke="#E2E8F0" />
                <XAxis dataKey="label" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="total"
                  name={t('dashboard.chart.total')}
                  fill="#6366F1"
                  fillOpacity={0.12}
                  stroke="#6366F1"
                />
                <Bar
                  dataKey="summariesAndEvents"
                  name={t('dashboard.chart.summaries')}
                  fill={CHART_COLORS.summariesAndEvents}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="fullNfe"
                  name={t('dashboard.chart.fullNfe')}
                  fill={CHART_COLORS.fullNfe}
                  radius={[4, 4, 0, 0]}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </figure>
        </>
      )}
    </Card>
  );
}
