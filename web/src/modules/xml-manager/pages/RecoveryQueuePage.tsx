import { useState } from 'react';
import type { RecoveryItemView, RecoveryStatus } from '../../../shared/api/types';
import { formatDateTime, formatNsu } from '../../../shared/format';
import { Header } from '../../../shared/layout/Header';
import { t, type MessageKey } from '../../../shared/messages';
import { useCompanySelection } from '../../../shared/selection/CompanySelectionProvider';
import { Badge, type BadgeVariant } from '../../../shared/ui/Badge';
import { Card } from '../../../shared/ui/Card';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { Pagination, Table, type TableColumn } from '../../../shared/ui/Table';
import { useRecoveryQueue } from '../api';

const STATUS: Record<RecoveryStatus, { key: MessageKey; variant: BadgeVariant }> = {
  PENDING: { key: 'recovery.status.pending', variant: 'warning' },
  RECOVERED: { key: 'recovery.status.recovered', variant: 'success' },
  NOT_FOUND_DISCARDED: { key: 'recovery.status.discarded', variant: 'neutral' },
  FAILED: { key: 'recovery.status.failed', variant: 'danger' },
};

const TABS: { status: RecoveryStatus | null; label: MessageKey }[] = [
  { status: 'PENDING', label: 'recovery.summary.pending' },
  { status: 'RECOVERED', label: 'recovery.summary.recovered' },
  { status: 'NOT_FOUND_DISCARDED', label: 'recovery.summary.discarded' },
  { status: 'FAILED', label: 'recovery.summary.failed' },
  { status: null, label: 'recovery.tab.all' },
];

const COLUMNS: TableColumn<RecoveryItemView>[] = [
  { key: 'nsu', header: t('recovery.col.nsu'), render: (r) => formatNsu(r.nsu) },
  {
    key: 'status',
    header: t('recovery.col.status'),
    render: (r) => (
      <Badge variant={STATUS[r.status].variant} dot>
        {t(STATUS[r.status].key)}
      </Badge>
    ),
  },
  { key: 'attempts', header: t('recovery.col.attempts'), render: (r) => r.retryCount },
  {
    key: 'next',
    header: t('recovery.col.nextAttempt'),
    render: (r) => (r.nextAttemptAt ? formatDateTime(r.nextAttemptAt) : t('common.dash')),
  },
  {
    key: 'last',
    header: t('recovery.col.lastResponse'),
    render: (r) => (r.lastCStat ? `${r.lastCStat} — ${r.lastXMotivo ?? ''}` : t('common.dash')),
  },
];

export function RecoveryQueuePage() {
  const { selectedCompanyId, companies } = useCompanySelection();
  const companyId = selectedCompanyId ?? (companies.length === 1 ? companies[0]!.id : null);
  const [status, setStatus] = useState<RecoveryStatus | null>('PENDING');
  const [page, setPage] = useState(1);
  const { data, error } = useRecoveryQueue(companyId, status, page);

  const summary = data?.summary;
  const done = summary ? summary.recovered + summary.notFoundDiscarded + summary.failed : 0;
  const total = summary ? done + summary.pending : 0;

  return (
    <>
      <Header title={t('recovery.title')} subtitle={t('recovery.subtitle')} />
      <div className="mt-6 space-y-4">
        {companyId === null ? (
          <EmptyState title={t('recovery.selectCompany')} />
        ) : (
          <>
            {error ? (
              <p role="alert" className="text-status-danger-fg">
                {error.message}
              </p>
            ) : null}
            {summary ? (
              <Card title={t('recovery.summary.title')}>
                <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  {(
                    [
                      ['recovery.summary.pending', summary.pending],
                      ['recovery.summary.recovered', summary.recovered],
                      ['recovery.summary.discarded', summary.notFoundDiscarded],
                      ['recovery.summary.failed', summary.failed],
                    ] as const
                  ).map(([label, count]) => (
                    <div key={label}>
                      <dt className="text-sm text-slate-600">{t(label)}</dt>
                      <dd className="text-2xl font-bold text-slate-900">{count}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-4 text-sm text-slate-600">
                  {t('recovery.progress', { done, total })}
                </p>
                <div
                  role="progressbar"
                  aria-label={t('recovery.progress', { done, total })}
                  aria-valuemin={0}
                  aria-valuenow={done}
                  aria-valuemax={total}
                  className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
                >
                  <div
                    className="h-full bg-primary"
                    style={{ width: `${total === 0 ? 0 : (done / total) * 100}%` }}
                  />
                </div>
                {summary.targetNsu !== null ? (
                  <p className="mt-2 text-sm text-slate-600">
                    {t('recovery.target', { nsu: formatNsu(summary.targetNsu) })}
                  </p>
                ) : null}
              </Card>
            ) : null}
            <Card>
              <div role="tablist" aria-label={t('recovery.tabs')} className="mb-4 flex gap-2">
                {TABS.map((tab) => (
                  <button
                    key={tab.label}
                    type="button"
                    role="tab"
                    aria-selected={status === tab.status}
                    onClick={() => {
                      setStatus(tab.status);
                      setPage(1);
                    }}
                    className={
                      status === tab.status
                        ? 'rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-white'
                        : 'rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100'
                    }
                  >
                    {t(tab.label)}
                  </button>
                ))}
              </div>
              <Table
                caption={t('recovery.table')}
                columns={COLUMNS}
                rows={data?.items ?? []}
                rowKey={(r) => r.id}
                emptyMessage={t('recovery.empty')}
              />
              {data ? (
                <Pagination
                  page={data.page}
                  pageSize={data.pageSize}
                  total={data.total}
                  onPageChange={setPage}
                />
              ) : null}
            </Card>
          </>
        )}
      </div>
    </>
  );
}
