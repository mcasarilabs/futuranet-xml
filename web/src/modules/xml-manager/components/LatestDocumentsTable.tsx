import { Link } from 'react-router';
import type { DocumentListItem } from '../../../shared/api/types';
import { formatDateTime, formatMoney } from '../../../shared/format';
import { t } from '../../../shared/messages';
import { Card } from '../../../shared/ui/Card';
import { Table, type TableColumn } from '../../../shared/ui/Table';
import { XM_PATHS } from '../paths';
import { DocumentActions } from './DocumentActions';
import { documentLabel } from './document-status';
import { DocumentStatusBadge } from './DocumentStatusBadge';

const COLUMNS: TableColumn<DocumentListItem>[] = [
  { key: 'document', header: t('documents.col.document'), render: (d) => documentLabel(d) },
  {
    key: 'emitter',
    header: t('documents.col.emitter'),
    render: (d) => d.emitName ?? t('common.dash'),
  },
  {
    key: 'value',
    header: t('documents.col.value'),
    align: 'right',
    render: (d) => (d.vNf === null ? t('common.dash') : formatMoney(d.vNf)),
  },
  {
    key: 'status',
    header: t('documents.col.status'),
    render: (d) => <DocumentStatusBadge document={d} />,
  },
  {
    key: 'dateTime',
    header: t('documents.col.dateTime'),
    render: (d) => formatDateTime(d.createdAt),
  },
  {
    key: 'actions',
    header: t('documents.col.actions'),
    align: 'right',
    render: (d) => <DocumentActions document={d} />,
  },
];

export function LatestDocumentsTable({ documents }: { documents: DocumentListItem[] }) {
  return (
    <Card
      title={t('dashboard.latest.title')}
      action={
        <Link to={XM_PATHS.explorer} className="text-sm font-medium text-primary hover:underline">
          {t('dashboard.latest.viewAll')}
        </Link>
      }
    >
      <Table
        caption={t('dashboard.latest.title')}
        columns={COLUMNS}
        rows={documents}
        rowKey={(d) => d.id}
        emptyMessage={t('dashboard.latest.empty')}
      />
    </Card>
  );
}
