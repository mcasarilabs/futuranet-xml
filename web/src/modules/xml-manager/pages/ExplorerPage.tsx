import { FileArchive } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { ApiError } from '../../../shared/api/client';
import type { DocumentListItem } from '../../../shared/api/types';
import { formatCnpj, formatCpf, formatDateTime, formatMoney } from '../../../shared/format';
import { normalizeDigits } from '../../../shared/ids';
import { Header } from '../../../shared/layout/Header';
import { t } from '../../../shared/messages';
import { useCompanySelection } from '../../../shared/selection/CompanySelectionProvider';
import { usePeriod } from '../../../shared/selection/PeriodProvider';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { useToast } from '../../../shared/ui/Toast';
import { Pagination, Table, type TableColumn } from '../../../shared/ui/Table';
import { exportDocumentsZip, useDocuments, type DocumentFilter } from '../api';
import { DocumentDrawer } from '../components/DocumentDrawer';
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

export function ExplorerPage() {
  const [searchParams] = useSearchParams();
  const { selectedCompanyId, isLoading } = useCompanySelection();
  const period = usePeriod();
  const [applied, setApplied] = useState<FilterForm>(() => formFromQuery(searchParams.get('q')));
  const [page, setPage] = useState(1);
  const toast = useToast();
  const [openId, setOpenId] = useState<string | null>(() => searchParams.get('documentId'));
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [exporting, setExporting] = useState(false);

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
    setSelected(new Set());
  }

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function onExport() {
    setExporting(true);
    try {
      await exportDocumentsZip([...selected]);
      toast.show(t('explorer.exportDone'));
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : t('errors.unexpected'), 'error');
    } finally {
      setExporting(false);
    }
  }

  const rows = data?.items ?? [];
  const allSelected = rows.length > 0 && rows.every((d) => selected.has(d.id));
  const columns: TableColumn<DocumentListItem>[] = [
    {
      key: 'select',
      header: (
        <input
          type="checkbox"
          aria-label={t('explorer.selectAll')}
          checked={allSelected}
          onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((d) => d.id)))}
        />
      ),
      render: (d) => (
        <input
          type="checkbox"
          aria-label={t('explorer.select', { document: documentLabel(d) })}
          checked={selected.has(d.id)}
          onChange={() => toggle(d.id)}
        />
      ),
    },
    {
      key: 'document',
      header: t('documents.col.document'),
      render: (d) => (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={openId === d.id}
          onClick={() => setOpenId(d.id)}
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
  const openItem = rows.find((d) => d.id === openId);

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
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm text-slate-600">{t('explorer.total', { count: data.total })}</p>
              <Button
                variant="secondary"
                disabled={selected.size === 0}
                loading={exporting}
                onClick={() => void onExport()}
              >
                <FileArchive aria-hidden="true" className="h-4 w-4" />
                {selected.size > 0
                  ? t('explorer.exportCount', { count: selected.size })
                  : t('explorer.export')}
              </Button>
            </div>
            <Table
              caption={t('explorer.table')}
              columns={columns}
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
      <DocumentDrawer
        documentId={openId}
        fallbackTitle={openItem ? documentLabel(openItem) : undefined}
        onClose={() => setOpenId(null)}
      />
    </>
  );
}
