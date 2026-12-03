import { XMLParser, XMLValidator } from 'fast-xml-parser';

export type ImportClassification =
  { kind: 'OK'; schema: string } | { kind: 'SKIP'; reason: 'INVALID_XML' | 'UNSUPPORTED_TYPE' };

const ROOTS: Record<string, { prefix: string; defaultVersion: string }> = {
  nfeProc: { prefix: 'procNFe', defaultVersion: '4.00' },
  procNFe: { prefix: 'procNFe', defaultVersion: '4.00' },
  resNFe: { prefix: 'resNFe', defaultVersion: '1.01' },
  resEvento: { prefix: 'resEvento', defaultVersion: '1.01' },
  procEventoNFe: { prefix: 'procEventoNFe', defaultVersion: '1.00' },
};

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
});

/** Maps an XML document to the synthetic schema name the ingestion pipeline classifies by. */
export function classifyImportXml(input: string): ImportClassification {
  const xml = (input.charCodeAt(0) === 0xfeff ? input.slice(1) : input).trim();
  if (xml === '' || XMLValidator.validate(xml) !== true) {
    return { kind: 'SKIP', reason: 'INVALID_XML' };
  }
  const parsed = parser.parse(xml) as Record<string, unknown>;
  const rootName = Object.keys(parsed).find((k) => !k.startsWith('?'));
  const spec = rootName ? ROOTS[rootName] : undefined;
  if (!rootName || !spec) return { kind: 'SKIP', reason: 'UNSUPPORTED_TYPE' };
  const root = parsed[rootName] as Record<string, unknown> | string;
  const versao =
    typeof root === 'object' && root !== null && typeof root['@_versao'] === 'string'
      ? root['@_versao']
      : spec.defaultVersion;
  return { kind: 'OK', schema: `${spec.prefix}_v${versao}.xsd` };
}
