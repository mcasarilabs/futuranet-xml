import type { DocType } from '../domain/document-types.js';
import { SefazResponseFormatError, parseSefazXml, textOf } from './xml-parser.js';

export interface DocumentMetadata {
  chNFe: string | null;
  cnpjEmit: string | null;
  cpfEmit: string | null;
  emitName: string | null;
  emitIe: string | null;
  cnpjDest: string | null;
  dhEmi: Date | null;
  tpNf: number | null;
  /** Decimal string exactly as in the XML, e.g. "1234.56". */
  vNf: string | null;
  cSitNfe: number | null;
  nProt: string | null;
  dhRecbto: Date | null;
  tpEvento: string | null;
  nSeqEvento: number | null;
  xEvento: string | null;
  nNf: string | null;
  serie: string | null;
}

export function emptyMetadata(): DocumentMetadata {
  return {
    chNFe: null,
    cnpjEmit: null,
    cpfEmit: null,
    emitName: null,
    emitIe: null,
    cnpjDest: null,
    dhEmi: null,
    tpNf: null,
    vNf: null,
    cSitNfe: null,
    nProt: null,
    dhRecbto: null,
    tpEvento: null,
    nSeqEvento: null,
    xEvento: null,
    nNf: null,
    serie: null,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function toDate(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function toInt(value: string | null): number | null {
  if (!value) return null;
  const n = Number.parseInt(value, 10);
  return Number.isNaN(n) ? null : n;
}

function requireRoot(xml: string, rootName: string): Record<string, unknown> {
  const root = asRecord(parseSefazXml(xml)[rootName]);
  if (!root) throw new SefazResponseFormatError(`${rootName} not found`);
  return root;
}

function resNfeMetadata(xml: string, interestedCnpj: string): DocumentMetadata {
  const root = requireRoot(xml, 'resNFe');
  const chNFe = textOf(root.chNFe);
  return {
    ...emptyMetadata(),
    chNFe,
    cnpjEmit: textOf(root.CNPJ),
    cpfEmit: textOf(root.CPF),
    emitName: textOf(root.xNome),
    emitIe: textOf(root.IE),
    // resNFe has no <dest>: the interested party is, by definition, the recipient.
    cnpjDest: interestedCnpj,
    dhEmi: toDate(textOf(root.dhEmi)),
    tpNf: toInt(textOf(root.tpNF)),
    vNf: textOf(root.vNF),
    cSitNfe: toInt(textOf(root.cSitNFe)),
    nProt: textOf(root.nProt),
    dhRecbto: toDate(textOf(root.dhRecbto)),
    // Derived from the access key so summaries can show "NF-e nº" (leading zeros dropped).
    nNf: chNFe ? String(Number(chNFe.slice(25, 34))) : null,
    serie: chNFe ? String(Number(chNFe.slice(22, 25))) : null,
  };
}

const AUTHORIZED_CSTATS = new Set(['100', '150']);
const DENIED_CSTATS = new Set(['110', '205', '301', '302', '303']);

function procNfeMetadata(xml: string): DocumentMetadata {
  const root = requireRoot(xml, 'nfeProc');
  const inf = asRecord(asRecord(root.NFe)?.infNFe);
  if (!inf) throw new SefazResponseFormatError('infNFe not found in nfeProc');
  const prot = asRecord(asRecord(root.protNFe)?.infProt);
  const emit = asRecord(inf.emit);
  const ide = asRecord(inf.ide);
  const idAttr = textOf(inf['@_Id']);

  const protCStat = textOf(prot?.cStat);
  let cSitNfe: number | null = null;
  if (protCStat && AUTHORIZED_CSTATS.has(protCStat)) cSitNfe = 1;
  else if (protCStat && DENIED_CSTATS.has(protCStat)) cSitNfe = 2;

  return {
    ...emptyMetadata(),
    chNFe: textOf(prot?.chNFe) ?? (idAttr ? idAttr.replace(/^NFe/, '') : null),
    cnpjEmit: textOf(emit?.CNPJ),
    cpfEmit: textOf(emit?.CPF),
    emitName: textOf(emit?.xNome),
    emitIe: textOf(emit?.IE),
    // The recipient comes from the document itself, not from the interested party.
    cnpjDest: textOf(asRecord(inf.dest)?.CNPJ),
    dhEmi: toDate(textOf(ide?.dhEmi)),
    tpNf: toInt(textOf(ide?.tpNF)),
    vNf: textOf(asRecord(asRecord(inf.total)?.ICMSTot)?.vNF),
    cSitNfe,
    nProt: textOf(prot?.nProt),
    dhRecbto: toDate(textOf(prot?.dhRecbto)),
    nNf: textOf(ide?.nNF),
    serie: textOf(ide?.serie),
  };
}

function resEventoMetadata(xml: string): DocumentMetadata {
  const root = requireRoot(xml, 'resEvento');
  return {
    ...emptyMetadata(),
    chNFe: textOf(root.chNFe),
    cnpjEmit: textOf(root.CNPJ),
    cpfEmit: textOf(root.CPF),
    // Events are indexed by the event date.
    dhEmi: toDate(textOf(root.dhEvento)),
    nProt: textOf(root.nProt),
    dhRecbto: toDate(textOf(root.dhRecbto)),
    tpEvento: textOf(root.tpEvento),
    nSeqEvento: toInt(textOf(root.nSeqEvento)),
    xEvento: textOf(root.xEvento),
  };
}

function procEventoMetadata(xml: string): DocumentMetadata {
  const root = requireRoot(xml, 'procEventoNFe');
  const ev = asRecord(asRecord(root.evento)?.infEvento);
  if (!ev) throw new SefazResponseFormatError('infEvento not found in procEventoNFe');
  const ret = asRecord(asRecord(root.retEvento)?.infEvento);
  return {
    ...emptyMetadata(),
    chNFe: textOf(ev.chNFe),
    cnpjEmit: textOf(ev.CNPJ),
    cpfEmit: textOf(ev.CPF),
    cnpjDest: textOf(ret?.CNPJDest),
    dhEmi: toDate(textOf(ev.dhEvento)),
    // The protocol is the event's (retEvento), never detEvento/nProt (the cancelled NF-e's).
    nProt: textOf(ret?.nProt),
    dhRecbto: toDate(textOf(ret?.dhRegEvento)),
    tpEvento: textOf(ev.tpEvento),
    nSeqEvento: toInt(textOf(ev.nSeqEvento)),
    xEvento: textOf(ret?.xEvento) ?? textOf(asRecord(ev.detEvento)?.descEvento),
  };
}

/** Extracts the indexed metadata of a document. Throws when the root does not match `docType`. */
export function extractMetadata(
  docType: DocType,
  xml: string,
  interestedCnpj: string,
): DocumentMetadata {
  switch (docType) {
    case 'UNKNOWN':
      return emptyMetadata();
    case 'RES_NFE':
      return resNfeMetadata(xml, interestedCnpj);
    case 'PROC_NFE':
      return procNfeMetadata(xml);
    case 'RES_EVENTO':
      return resEventoMetadata(xml);
    case 'PROC_EVENTO':
      return procEventoMetadata(xml);
  }
}
