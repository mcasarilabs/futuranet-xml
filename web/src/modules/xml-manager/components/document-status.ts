import type {
  CienciaStatus,
  DocSource,
  DocType,
  DocumentListItem,
} from '../../../shared/api/types';
import { formatDocumentNumber } from '../../../shared/format';
import { t } from '../../../shared/messages';
import type { BadgeVariant } from '../../../shared/ui/Badge';

type LabelInput = Pick<DocumentListItem, 'docType' | 'chNFe' | 'tpEvento' | 'xEvento'>;

export function documentLabel(d: LabelInput): string {
  if ((d.docType === 'RES_NFE' || d.docType === 'PROC_NFE') && d.chNFe) {
    return t('document.label.nfe', { number: formatDocumentNumber(d.chNFe) });
  }
  if (d.docType === 'RES_EVENTO' || d.docType === 'PROC_EVENTO') {
    return t('document.label.event', { name: d.xEvento ?? d.tpEvento ?? '' });
  }
  return t('document.label.unknown');
}

export function documentStatus(d: DocumentListItem): { label: string; variant: BadgeVariant } {
  if (d.docType === 'RES_EVENTO' || d.docType === 'PROC_EVENTO' || d.docType === 'UNKNOWN') {
    return { label: t('document.status.event'), variant: 'neutral' };
  }
  if (d.cSitNfe === 3) return { label: t('document.status.canceled'), variant: 'danger' };
  if (d.cSitNfe === 2) return { label: t('document.status.denied'), variant: 'neutral' };
  if (d.docType === 'RES_NFE') {
    if (d.cienciaStatus === 'SENT') {
      return { label: t('document.status.cienciaSent'), variant: 'info' };
    }
    if (d.cienciaStatus === 'REGISTERED' || d.cienciaStatus === 'DUPLICATE') {
      return { label: t('document.status.cienciaRegistered'), variant: 'info' };
    }
    return { label: t('document.status.awaitingCiencia'), variant: 'info' };
  }
  return { label: t('document.status.authorized'), variant: 'success' };
}

export function canRequestCiencia(d: DocumentListItem): boolean {
  return (
    d.docType === 'RES_NFE' &&
    d.cSitNfe === 1 &&
    (d.cienciaStatus === null ||
      d.cienciaStatus === 'PENDING' ||
      d.cienciaStatus === 'REJECTED' ||
      d.cienciaStatus === 'FAILED')
  );
}

export function docTypeLabel(type: DocType): string {
  switch (type) {
    case 'RES_NFE':
      return t('docType.resNfe');
    case 'PROC_NFE':
      return t('docType.procNfe');
    case 'RES_EVENTO':
      return t('docType.resEvento');
    case 'PROC_EVENTO':
      return t('docType.procEvento');
    case 'UNKNOWN':
      return t('docType.unknown');
  }
}

export function sourceLabel(source: DocSource): string {
  switch (source) {
    case 'DIST_NSU':
      return t('source.distNsu');
    case 'CONS_NSU':
      return t('source.consNsu');
    case 'CONS_CH_NFE':
      return t('source.consChNfe');
    case 'IMPORT':
      return t('source.import');
  }
}

export function manifestationLabel(status: CienciaStatus | null): string {
  switch (status) {
    case null:
      return t('manifestation.none');
    case 'PENDING':
      return t('manifestation.pending');
    case 'SENT':
      return t('manifestation.sent');
    case 'REGISTERED':
      return t('manifestation.registered');
    case 'DUPLICATE':
      return t('manifestation.duplicate');
    case 'REJECTED':
      return t('manifestation.rejected');
    case 'FAILED':
      return t('manifestation.failed');
  }
}
