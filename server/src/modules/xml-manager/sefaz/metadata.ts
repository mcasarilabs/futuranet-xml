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
    default:
      throw new Error(`metadata extraction not implemented for ${docType}`);
  }
}
