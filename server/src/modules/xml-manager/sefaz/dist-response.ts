import { type Environment, isEnvironment } from '../domain/document-types.js';
import { parseNsu } from '../domain/nsu.js';
import { SefazResponseFormatError, parseSefazXml, textOf } from './xml-parser.js';

export interface RawDocZip {
  /** `docZip@NSU` is optional since NT v1.15; absent or malformed → null. */
  nsu: number | null;
  schema: string;
  base64: string;
}

export interface RetDistDFeInt {
  tpAmb: Environment;
  verAplic: string;
  cStat: string;
  xMotivo: string;
  dhResp: string;
  ultNsu: number | null;
  maxNsu: number | null;
  docs: RawDocZip[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function optionalNsu(node: unknown, label: string): number | null {
  const text = textOf(node);
  if (!text) return null;
  try {
    return parseNsu(text);
  } catch {
    throw new SefazResponseFormatError(`Invalid ${label}: ${text}`);
  }
}

/** Parses a bare <retDistDFeInt>. Never decodes docZips: a bad item must not abort the batch. */
export function parseRetDistDFeInt(xml: string): RetDistDFeInt {
  const doc = parseSefazXml(xml, ['docZip']);
  const root = asRecord(doc.retDistDFeInt);
  if (!root) throw new SefazResponseFormatError('retDistDFeInt not found');

  const cStat = textOf(root.cStat);
  if (!cStat) throw new SefazResponseFormatError('cStat missing in retDistDFeInt');

  const tpAmb = Number(textOf(root.tpAmb));
  if (!isEnvironment(tpAmb)) throw new SefazResponseFormatError('tpAmb must be 1 or 2');

  const items = asRecord(root.loteDistDFeInt)?.docZip;
  const docs: RawDocZip[] = [];
  if (Array.isArray(items)) {
    for (const item of items) {
      const record = asRecord(item);
      let nsu: number | null = null;
      try {
        const attr = textOf(record?.['@_NSU']);
        nsu = attr ? parseNsu(attr) : null;
      } catch {
        nsu = null;
      }
      docs.push({
        nsu,
        schema: textOf(record?.['@_schema']) ?? '',
        base64: textOf(item) ?? '',
      });
    }
  }

  return {
    tpAmb,
    verAplic: textOf(root.verAplic) ?? '',
    cStat,
    xMotivo: textOf(root.xMotivo) ?? '',
    dhResp: textOf(root.dhResp) ?? '',
    ultNsu: optionalNsu(root.ultNSU, 'ultNSU'),
    maxNsu: optionalNsu(root.maxNSU, 'maxNSU'),
    docs,
  };
}
