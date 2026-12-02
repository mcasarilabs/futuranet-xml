import { SefazResponseFormatError, parseSefazXml, textOf } from './xml-parser.js';

export interface RetEvento {
  cStat: string;
  xMotivo: string;
  chNFe: string;
  tpEvento: string;
  nSeqEvento: number;
  /** Absent when the event was not registered (e.g. 573 duplicate). */
  nProt: string | null;
}

export interface RetEnvEvento {
  /** Lot-level status (128 = lot processed; anything else rejects the whole lot). */
  cStat: string;
  xMotivo: string;
  events: RetEvento[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

/** Parses a bare <retEnvEvento> namespace-agnostically. */
export function parseRetEnvEvento(xml: string): RetEnvEvento {
  const root = asRecord(parseSefazXml(xml, ['retEvento']).retEnvEvento);
  if (!root) throw new SefazResponseFormatError('retEnvEvento not found');
  const cStat = textOf(root.cStat);
  if (!cStat) throw new SefazResponseFormatError('cStat missing in retEnvEvento');

  const items = root.retEvento;
  const events: RetEvento[] = [];
  if (Array.isArray(items)) {
    for (const item of items) {
      const inf = asRecord(asRecord(item)?.infEvento);
      if (!inf) continue;
      events.push({
        cStat: textOf(inf.cStat) ?? '',
        xMotivo: textOf(inf.xMotivo) ?? '',
        chNFe: textOf(inf.chNFe) ?? '',
        tpEvento: textOf(inf.tpEvento) ?? '',
        nSeqEvento: Number.parseInt(textOf(inf.nSeqEvento) ?? '0', 10),
        nProt: textOf(inf.nProt),
      });
    }
  }
  return { cStat, xMotivo: textOf(root.xMotivo) ?? '', events };
}
