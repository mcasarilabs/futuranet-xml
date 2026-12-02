// server/test/modules/xml-manager/sefaz/classify.test.ts
import { describe, expect, it } from 'vitest';
import type { DocType } from '../../../../src/modules/xml-manager/domain/document-types.js';
import { classifySchema } from '../../../../src/modules/xml-manager/sefaz/classify.js';

describe('classifySchema', () => {
  it.each<[string, DocType]>([
    ['resNFe_v1.01.xsd', 'RES_NFE'],
    ['procNFe_v4.00.xsd', 'PROC_NFE'],
    ['resEvento_v1.01.xsd', 'RES_EVENTO'],
    ['procEventoNFe_v1.00.xsd', 'PROC_EVENTO'],
    ['resCTe_v1.00.xsd', 'UNKNOWN'],
    ['procEventoCTe_v3.00.xsd', 'UNKNOWN'],
    ['', 'UNKNOWN'],
    ['nfeProc', 'UNKNOWN'],
  ])('classifies %j as %s', (schema, expected) => {
    expect(classifySchema(schema)).toBe(expected);
  });
});
