import type { DocType } from '../domain/document-types.js';

const SCHEMA_PREFIXES: ReadonlyArray<[RegExp, DocType]> = [
  [/^resNFe_/, 'RES_NFE'],
  [/^procNFe_/, 'PROC_NFE'],
  [/^resEvento_/, 'RES_EVENTO'],
  [/^procEventoNFe_/, 'PROC_EVENTO'],
];

/** Maps the docZip `schema` attribute to our document type (case-sensitive; else UNKNOWN). */
export function classifySchema(schema: string): DocType {
  for (const [pattern, docType] of SCHEMA_PREFIXES) {
    if (pattern.test(schema)) return docType;
  }
  return 'UNKNOWN';
}
