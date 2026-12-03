import type { SefazHttpRequest } from '../../src/modules/xml-manager/sefaz/transport.js';
import { distSoapBody } from './fixtures.js';
import { SCHEMAS, accessKey, resNfeXml } from './nfe-docs.js';

/** SOAP reply of a consNSU that finds one resNFe stored under `nsu`. */
export function consNsu138Response(nsu: number): string {
  return distSoapBody({
    cStat: '138',
    xMotivo: 'Documento localizado',
    ultNsu: nsu,
    maxNsu: nsu,
    docs: [{ nsu, schema: SCHEMAS.resNFe, xml: resNfeXml({ chNFe: accessKey(nsu) }) }],
  });
}

export function consNsuResponse(cStat: string, xMotivo: string): string {
  return distSoapBody({ cStat, xMotivo });
}

/** The 15-digit NSU asked by a consNSU request, or null when the request is not a consNSU. */
export function consNsuOf(req: SefazHttpRequest): string | null {
  return req.body.match(/<consNSU><NSU>(\d{15})<\/NSU><\/consNSU>/)?.[1] ?? null;
}
