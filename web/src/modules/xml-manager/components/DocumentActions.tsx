import { CheckCircle2, Download } from 'lucide-react';
import type { DocumentListItem } from '../../../shared/api/types';
import { t } from '../../../shared/messages';
import { Button } from '../../../shared/ui/Button';
import { documentXmlUrl, useRequestCiencia } from '../api';
import { canRequestCiencia, documentLabel } from './document-status';

export function DocumentActions({ document }: { document: DocumentListItem }) {
  const ciencia = useRequestCiencia();
  const label = documentLabel(document);
  return (
    <div className="flex items-center justify-end gap-1">
      <a
        href={documentXmlUrl(document.id)}
        download
        aria-label={t('documents.downloadOf', { document: label })}
        title={t('documents.download')}
        className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
      >
        <Download aria-hidden="true" className="h-4 w-4" />
      </a>
      {canRequestCiencia(document) ? (
        <Button
          variant="ghost"
          size="sm"
          aria-label={t('documents.cienciaOf', { document: label })}
          title={t('documents.ciencia')}
          loading={ciencia.isPending}
          onClick={() => ciencia.mutate(document.id)}
        >
          <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
        </Button>
      ) : null}
    </div>
  );
}
