import { useState, type FormEvent } from 'react';
import type { QueryType, RequestOrigin, SefazRequestView } from '../../../shared/api/types';
import { formatCnpj, formatDateTime, formatNsu } from '../../../shared/format';
import { Header } from '../../../shared/layout/Header';
import { t } from '../../../shared/messages';
import { useCompanySelection } from '../../../shared/selection/CompanySelectionProvider';
import { usePeriod } from '../../../shared/selection/PeriodProvider';
import { Badge, type BadgeVariant } from '../../../shared/ui/Badge';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { Input, Select } from '../../../shared/ui/Input';
import { Pagination, Table, type TableColumn } from '../../../shared/ui/Table';
import { useSefazRequests, type SefazRequestFilter } from '../api';

export function queryTypeLabel(q: QueryType): string {
  switch (q) {
    case 'DIST_NSU':
      return t('queryType.distNsu');
    case 'CONS_NSU':
      return t('queryType.consNsu');
    case 'CONS_CH_NFE':
      return t('queryType.consChNfe');
    case 'EVENT_CIENCIA':
      return t('queryType.eventCiencia');
  }
}

export function originLabel(o: RequestOrigin): string {
  switch (o) {
    case 'SCHEDULER':
      return t('origin.scheduler');
    case 'RECOVERY':
      return t('origin.recovery');
    case 'MANUAL':
      return t('origin.manual');
    case 'CIENCIA':
      return t('origin.ciencia');
  }
}

export function cStatVariant(cStat: string): BadgeVariant {
  if (['135', '136', '138'].includes(cStat)) return 'success';
  if (cStat === '137') return 'info';
  if (cStat === '656') return 'danger';
  if (['108', '109'].includes(cStat)) return 'warning';
  return 'neutral';
}

function ResultBadge({ request }: { request: SefazRequestView }) {
  if (request.status === 'IN_FLIGHT') {
    return <Badge variant="info">{t('requestStatus.inFlight')}</Badge>;
  }
  if (request.status === 'TRANSPORT_ERROR') {
    return <Badge variant="danger">{t('requestStatus.transportError')}</Badge>;
  }
  return request.cStat ? (
    <Badge variant={cStatVariant(request.cStat)}>{request.cStat}</Badge>
  ) : (
    <>{t('common.dash')}</>
  );
}

const COLUMNS: TableColumn<SefazRequestView>[] = [
  {
    key: 'startedAt',
    header: t('sefazLog.col.startedAt'),
    render: (r) => formatDateTime(r.startedAt),
  },
  { key: 'company', header: t('sefazLog.col.company'), render: (r) => formatCnpj(r.cnpj) },
  {
    key: 'queryType',
    header: t('sefazLog.col.queryType'),
    render: (r) => queryTypeLabel(r.queryType),
  },
  { key: 'origin', header: t('sefazLog.col.origin'), render: (r) => originLabel(r.origin) },
  {
    key: 'nsu',
    header: t('sefazLog.col.nsu'),
    render: (r) =>
      r.requestNsu !== null ? formatNsu(r.requestNsu) : (r.chNfe ?? t('common.dash')),
  },
  { key: 'cStat', header: t('sefazLog.col.cStat'), render: (r) => <ResultBadge request={r} /> },
  {
    key: 'xMotivo',
    header: t('sefazLog.col.xMotivo'),
    render: (r) => r.xMotivo ?? r.errorMessage ?? t('common.dash'),
  },
  { key: 'docs', header: t('sefazLog.col.docs'), render: (r) => r.docCount ?? t('common.dash') },
  {
    key: 'latency',
    header: t('sefazLog.col.latency'),
    render: (r) =>
      r.latencyMs === null ? t('common.dash') : t('sefazLog.latencyMs', { ms: r.latencyMs }),
  },
];

interface LogForm {
  queryType: '' | QueryType;
  cStat: string;
  from: string | null;
  to: string | null;
}
const EMPTY_FORM: LogForm = { queryType: '', cStat: '', from: null, to: null };

export function SefazLogPage() {
  const { selectedCompanyId, isLoading } = useCompanySelection();
  const period = usePeriod();
  const [draft, setDraft] = useState<LogForm>(EMPTY_FORM);
  const [applied, setApplied] = useState<LogForm>(EMPTY_FORM);
  const [cStatError, setCStatError] = useState(false);
  const [page, setPage] = useState(1);

  const filter: SefazRequestFilter = {
    companyId: selectedCompanyId ?? undefined,
    queryType: applied.queryType || undefined,
    cStat: applied.cStat || undefined,
    from: applied.from ?? period.from,
    to: applied.to ?? period.to,
    page,
  };
  const { data, error } = useSefazRequests(filter, !isLoading);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (draft.cStat && !/^\d{3}$/.test(draft.cStat)) {
      setCStatError(true);
      return;
    }
    setCStatError(false);
    setApplied(draft);
    setPage(1);
  }

  return (
    <>
      <Header title={t('sefazLog.title')} subtitle={t('sefazLog.subtitle')} />
      <div className="mt-6 space-y-4">
        <Card>
          <form onSubmit={onSubmit} noValidate className="grid gap-3 md:grid-cols-5">
            <Select
              label={t('sefazLog.filter.queryType')}
              value={draft.queryType}
              onChange={(e) =>
                setDraft({ ...draft, queryType: e.target.value as LogForm['queryType'] })
              }
              options={[
                { value: '', label: t('sefazLog.filter.all') },
                { value: 'DIST_NSU', label: queryTypeLabel('DIST_NSU') },
                { value: 'CONS_NSU', label: queryTypeLabel('CONS_NSU') },
                { value: 'CONS_CH_NFE', label: queryTypeLabel('CONS_CH_NFE') },
                { value: 'EVENT_CIENCIA', label: queryTypeLabel('EVENT_CIENCIA') },
              ]}
            />
            <Input
              label={t('sefazLog.filter.cStat')}
              inputMode="numeric"
              value={draft.cStat}
              error={cStatError ? t('sefazLog.filter.cStatInvalid') : null}
              onChange={(e) => setDraft({ ...draft, cStat: e.target.value })}
            />
            <Input
              label={t('sefazLog.filter.from')}
              type="date"
              value={draft.from ?? period.from}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
            <Input
              label={t('sefazLog.filter.to')}
              type="date"
              value={draft.to ?? period.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
            <div className="flex items-end">
              <Button type="submit">{t('sefazLog.filter.apply')}</Button>
            </div>
          </form>
        </Card>
        {error ? (
          <p role="alert" className="text-status-danger-fg">
            {error.message}
          </p>
        ) : null}
        <Card>
          <Table
            caption={t('sefazLog.table')}
            columns={COLUMNS}
            rows={data?.items ?? []}
            rowKey={(r) => r.id}
            emptyMessage={t('sefazLog.empty')}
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
      </div>
    </>
  );
}
