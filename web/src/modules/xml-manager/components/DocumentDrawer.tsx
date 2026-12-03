import type { ReactNode } from 'react';
import {
  formatAccessKey,
  formatCnpj,
  formatCpf,
  formatDateTime,
  formatMoney,
  formatNsu,
} from '../../../shared/format';
import { t } from '../../../shared/messages';
import { Button } from '../../../shared/ui/Button';
import { Drawer } from '../../../shared/ui/Drawer';
import { documentXmlUrl, useDocument, useRequestCiencia } from '../api';
import {
  canRequestCiencia,
  docTypeLabel,
  documentLabel,
  manifestationLabel,
  sourceLabel,
} from './document-status';
import { DocumentStatusBadge } from './DocumentStatusBadge';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-600">{label}</dt>
      <dd className="break-all text-right font-medium text-slate-900">{children}</dd>
    </div>
  );
}

export function DocumentDrawer(props: {
  documentId: string | null;
  onClose(): void;
  fallbackTitle?: string;
}) {
  const { data: doc } = useDocument(props.documentId);
  const ciencia = useRequestCiencia();
  const dash = t('common.dash');
  const title = doc ? documentLabel(doc) : (props.fallbackTitle ?? '');

  return (
    <Drawer
      open={props.documentId !== null}
      title={title}
      onClose={props.onClose}
      footer={
        doc ? (
          <div className="flex flex-wrap gap-2">
            <a
              href={documentXmlUrl(doc.id)}
              download
              className="inline-flex items-center rounded-lg border border-card-border bg-card px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {t('documents.download')}
            </a>
            {canRequestCiencia(doc) ? (
              <Button loading={ciencia.isPending} onClick={() => ciencia.mutate(doc.id)}>
                {t('documents.ciencia')}
              </Button>
            ) : null}
          </div>
        ) : null
      }
    >
      {doc ? (
        <dl className="divide-y divide-card-border">
          <Row label={t('documentDrawer.accessKey')}>
            {doc.chNFe ? formatAccessKey(doc.chNFe) : dash}
          </Row>
          <Row label={t('documentDrawer.type')}>{docTypeLabel(doc.docType)}</Row>
          <Row label={t('documentDrawer.emitter')}>{doc.emitName ?? dash}</Row>
          <Row label={t('documentDrawer.emitterDocument')}>
            {doc.emitCnpj
              ? doc.emitCnpj.length === 11
                ? formatCpf(doc.emitCnpj)
                : formatCnpj(doc.emitCnpj)
              : dash}
          </Row>
          <Row label={t('documentDrawer.emitterIe')}>{doc.emitIe ?? dash}</Row>
          <Row label={t('documentDrawer.value')}>
            {doc.vNf === null ? dash : formatMoney(doc.vNf)}
          </Row>
          <Row label={t('documentDrawer.issuedAt')}>
            {doc.dhEmi ? formatDateTime(doc.dhEmi) : dash}
          </Row>
          <Row label={t('documentDrawer.situation')}>
            <DocumentStatusBadge document={doc} />
          </Row>
          <Row label={t('documentDrawer.protocol')}>{doc.nProt ?? dash}</Row>
          <Row label={t('documentDrawer.nsu')}>{doc.nsu === null ? dash : formatNsu(doc.nsu)}</Row>
          <Row label={t('documentDrawer.source')}>{sourceLabel(doc.source)}</Row>
          <Row label={t('documentDrawer.ciencia')}>{manifestationLabel(doc.cienciaStatus)}</Row>
        </dl>
      ) : null}
    </Drawer>
  );
}
