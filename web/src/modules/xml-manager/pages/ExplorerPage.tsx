import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { DocumentListItem } from '../../../shared/api/types';
import { formatCnpj, formatCpf, formatDateTime, formatMoney } from '../../../shared/format';
import { normalizeDigits } from '../../../shared/ids';
import { Header } from '../../../shared/layout/Header';
import { t } from '../../../shared/messages';
import { useCompanySelection } from '../../../shared/selection/CompanySelectionProvider';
import { usePeriod } from '../../../shared/selection/PeriodProvider';
import { Card } from '../../../shared/ui/Card';
import { Pagination, Table, type TableColumn } from '../../../shared/ui/Table';
import { useDocuments, type DocumentFilter } from '../api';
import { DocumentActions } from '../components/DocumentActions';
import { DocumentFilters, EMPTY_FILTER_FORM, type FilterForm } from '../components/DocumentFilters';
import { documentLabel } from '../components/document-status';
import { DocumentStatusBadge } from '../components/DocumentStatusBadge';

export const EXPLORER_PAGE_SIZE = 25;

const DOC_TYPES = {
  procNfe: 'PROC_NFE',
  resNfe: 'RES_NFE',
  events: 'RES_EVENTO,PROC_EVENTO',
} as const;
const PUNCTUATED_DIGITS = /^[\d./-]+$/;

function formFromQuery(q: string | null): FilterForm {
  const text = q?.trim() ?? '';
  if (!text) return EMPTY_FILTER_FORM;
  const digits = normalizeDigits(text);
  if (digits.length === 44) return { ...EMPTY_FILTER_FORM, chNFe: digits };
  return { ...EMPTY_FILTER_FORM, emitter: text };
}

function emitterDocument(doc: string): string {
  return doc.length === 11 ? formatCpf(doc) : formatCnpj(doc);
}

const COLUMNS: TableColumn<DocumentListItem>[] = [
  {
    key: 'document',
    header: t('documents.col.document'),
    render: (d) => (
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={false}
        className="font-medium text-primary hover:underline"
      >
        {documentLabel(d)}
      </button>
    ),
  },
  {
    key: 'emitter',
    header: t('documents.col.emitter'),
    render: (d) => (
      <div>
        <p>{d.emitName ?? t('common.dash')}</p>
        {d.emitCnpj ? (
          <p className="text-xs text-slate-500">{emitterDocument(d.emitCnpj)}</p>
        ) : null}
      </div>
    ),
  },
  {
    key: 'issuedAt',
    header: t('explorer.col.issuedAt'),
    render: (d) => (d.dhEmi ? formatDateTime(d.dhEmi) : t('common.dash')),
  },
  {
    key: 'value',
    header: t('documents.col.value'),
    align: 'right',
    render: (d) => (d.vNf === null ? t('common.dash') : formatMoney(d.vNf)),
  },
  {
    key: 'status',
    header: t('explorer.filter.situation'),
    render: (d) => <DocumentStatusBadge document={d} />,
  },
  {
    key: 'actions',
    header: t('documents.col.actions'),
    align: 'right',
    render: (d) => <DocumentActions document={d} />,
  },
];

export function ExplorerPage() {
  const [searchParams] = useSearchParams();
  const { selectedCompanyId, isLoading } = useCompanySelection();
  const period = usePeriod();
  const [applied, setApplied] = useState<FilterForm>(() => formFromQuery(searchParams.get('q')));
  const [page, setPage] = useState(1);

  const emitter = applied.emitter.trim();
  const filter: DocumentFilter = {
    companyId: selectedCompanyId ?? undefined,
    from: applied.from ?? period.from,
    to: applied.to ?? period.to,
    chNFe: applied.chNFe ? normalizeDigits(applied.chNFe) : undefined,
    emitter: emitter
      ? PUNCTUATED_DIGITS.test(emitter)
        ? normalizeDigits(emitter)
        : emitter
      : undefined,
    docType: applied.type ? DOC_TYPES[applied.type] : undefined,
    cSitNFe: applied.situation || undefined,
    page,
    pageSize: EXPLORER_PAGE_SIZE,
  };
  const { data, error } = useDocuments(filter, !isLoading);

  function apply(form: FilterForm) {
    setApplied(form);
    setPage(1);
  }

  return (
    <>
      <Header title={t('explorer.title')} subtitle={t('explorer.subtitle')} />
      <div className="mt-6 space-y-4">
        <Card>
          <DocumentFilters
            value={applied}
            onApply={apply}
            onClear={() => apply(EMPTY_FILTER_FORM)}
          />
        </Card>
        {error ? (
          <p role="alert" className="text-status-danger-fg">
            {error.message}
          </p>
        ) : null}
        {data ? (
          <Card>
            <p className="mb-3 text-sm text-slate-600">
              {t('explorer.total', { count: data.total })}
            </p>
            <Table
              caption={t('explorer.table')}
              columns={COLUMNS}
              rows={data.items}
              rowKey={(d) => d.id}
              emptyMessage={t('explorer.empty')}
            />
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onPageChange={setPage}
            />
          </Card>
        ) : null}
      </div>
    </>
  );
}
