import { create } from 'xmlbuilder2';
import { isValidAccessKey } from '../../../shared/ids/access-key.js';
import { isValidCnpj } from '../../../shared/ids/cnpj.js';
import { UF_IBGE_CODES } from '../../../shared/ids/uf.js';
import { type Environment, isEnvironment } from '../domain/document-types.js';
import { formatNsu } from '../domain/nsu.js';

export type DistQuery =
  | { kind: 'DIST_NSU'; ultNsu: number }
  | { kind: 'CONS_NSU'; nsu: number }
  | { kind: 'CONS_CH_NFE'; chNFe: string };

export interface DistRequest {
  tpAmb: Environment;
  /** IBGE code of the interested party's UF. */
  cUFAutor: number;
  /** 14 digits. */
  cnpj: string;
  query: DistQuery;
}

/** SEFAZ rejects request XML above 10 KB (cStat 214). */
export const MAX_REQUEST_BYTES = 10_240;

export class RequestTooLargeError extends Error {
  override name = 'RequestTooLargeError';

  constructor(readonly bytes: number) {
    super(`Request XML has ${bytes} bytes; the limit is ${MAX_REQUEST_BYTES}`);
  }
}

export function assertRequestSize(xml: string): void {
  const bytes = Buffer.byteLength(xml, 'utf8');
  if (bytes > MAX_REQUEST_BYTES) throw new RequestTooLargeError(bytes);
}

const NFE_NAMESPACE = 'http://www.portalfiscal.inf.br/nfe';

/**
 * Builds the distDFeInt v1.01 data area: UTF-8, no XML declaration, no namespace prefixes.
 * Throws RangeError naming the invalid field.
 */
export function buildDistDFeInt(req: DistRequest): string {
  if (!isEnvironment(req.tpAmb)) throw new RangeError('tpAmb must be 1 or 2');
  if (!Object.values(UF_IBGE_CODES).includes(req.cUFAutor)) {
    throw new RangeError(`cUFAutor is not an IBGE UF code: ${req.cUFAutor}`);
  }
  if (!/^\d{14}$/.test(req.cnpj) || !isValidCnpj(req.cnpj)) {
    throw new RangeError('cnpj must be a valid 14-digit CNPJ');
  }

  const root = create()
    .ele(NFE_NAMESPACE, 'distDFeInt', { versao: '1.01' })
    .ele('tpAmb')
    .txt(String(req.tpAmb))
    .up()
    .ele('cUFAutor')
    .txt(String(req.cUFAutor))
    .up()
    .ele('CNPJ')
    .txt(req.cnpj)
    .up();

  const query = req.query;
  switch (query.kind) {
    case 'DIST_NSU':
      root.ele('distNSU').ele('ultNSU').txt(formatNsu(query.ultNsu));
      break;
    case 'CONS_NSU':
      root.ele('consNSU').ele('NSU').txt(formatNsu(query.nsu));
      break;
    case 'CONS_CH_NFE':
      if (!/^\d{44}$/.test(query.chNFe) || !isValidAccessKey(query.chNFe)) {
        throw new RangeError('chNFe must be a valid 44-digit access key');
      }
      root.ele('consChNFe').ele('chNFe').txt(query.chNFe);
      break;
  }

  const xml = root.end({ headless: true });
  assertRequestSize(xml);
  return xml;
}
