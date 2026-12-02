import { create } from 'xmlbuilder2';
import { isValidAccessKey } from '../../../shared/ids/access-key.js';
import { isValidCnpj } from '../../../shared/ids/cnpj.js';
import { type Environment, isEnvironment } from '../domain/document-types.js';

/** Ciência da Operação (manifestação do destinatário). */
export const TP_EVENTO_CIENCIA = '210210';
/** cOrgao of the Ambiente Nacional (not a UF). */
export const C_ORGAO_AN = 91;

const NFE_NAMESPACE = 'http://www.portalfiscal.inf.br/nfe';
const DH_EVENTO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/;

export interface CienciaEventInput {
  tpAmb: Environment;
  /** The interested party (recipient) CNPJ, 14 digits. */
  cnpj: string;
  chNFe: string;
  /** `YYYY-MM-DDThh:mm:ss±hh:mm`, see formatDhEvento. */
  dhEvento: string;
}

/** `YYYY-MM-DDThh:mm:ss±hh:mm` in America/Sao_Paulo (milliseconds dropped). */
export function formatDhEvento(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';
  const zone = part('timeZoneName'); // 'GMT-03:00', or bare 'GMT' for UTC
  const offset = zone === 'GMT' ? '+00:00' : zone.replace('GMT', '');
  return (
    `${part('year')}-${part('month')}-${part('day')}` +
    `T${part('hour')}:${part('minute')}:${part('second')}${offset}`
  );
}

/** Builds the UNSIGNED <evento> of a Ciência da Operação (nSeqEvento is always 1). */
export function buildCienciaEvento(input: CienciaEventInput): string {
  if (!isEnvironment(input.tpAmb)) throw new RangeError('tpAmb must be 1 or 2');
  if (!/^\d{14}$/.test(input.cnpj) || !isValidCnpj(input.cnpj)) {
    throw new RangeError('cnpj must be a valid 14-digit CNPJ');
  }
  if (!/^\d{44}$/.test(input.chNFe) || !isValidAccessKey(input.chNFe)) {
    throw new RangeError('chNFe must be a valid 44-digit access key');
  }
  if (!DH_EVENTO_PATTERN.test(input.dhEvento)) {
    throw new RangeError('dhEvento must look like YYYY-MM-DDThh:mm:ss-03:00');
  }

  const inf = create()
    .ele(NFE_NAMESPACE, 'evento', { versao: '1.00' })
    .ele('infEvento', { Id: `ID${TP_EVENTO_CIENCIA}${input.chNFe}01` });
  inf.ele('cOrgao').txt(String(C_ORGAO_AN));
  inf.ele('tpAmb').txt(String(input.tpAmb));
  inf.ele('CNPJ').txt(input.cnpj);
  inf.ele('chNFe').txt(input.chNFe);
  inf.ele('dhEvento').txt(input.dhEvento);
  inf.ele('tpEvento').txt(TP_EVENTO_CIENCIA);
  inf.ele('nSeqEvento').txt('1');
  inf.ele('verEvento').txt('1.00');
  // "Ciencia da Operacao" is a schema-mandated protocol literal (no accents), not UI copy.
  inf.ele('detEvento', { versao: '1.00' }).ele('descEvento').txt('Ciencia da Operacao');
  return inf.doc().end({ headless: true });
}

/** SEFAZ accepts at most 20 events per lot. */
export const MAX_EVENTS_PER_LOT = 20;

/**
 * Wraps already SIGNED eventos in an envEvento lot. Plain string concatenation on purpose:
 * the signed eventos must be inserted byte-for-byte (re-serializing would break the signature).
 */
export function buildEnvEvento(idLote: string, signedEventos: string[]): string {
  if (!/^\d{15}$/.test(idLote)) throw new RangeError('idLote must be exactly 15 digits');
  if (signedEventos.length < 1 || signedEventos.length > MAX_EVENTS_PER_LOT) {
    throw new RangeError(`a lot must carry 1 to ${MAX_EVENTS_PER_LOT} events`);
  }
  if (signedEventos.some((evento) => evento.trim().startsWith('<?xml'))) {
    throw new RangeError('eventos must not carry an XML declaration');
  }
  return (
    `<envEvento xmlns="${NFE_NAMESPACE}" versao="1.00"><idLote>${idLote}</idLote>` +
    `${signedEventos.join('')}</envEvento>`
  );
}
