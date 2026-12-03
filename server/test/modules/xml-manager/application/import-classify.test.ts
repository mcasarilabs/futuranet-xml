import { describe, expect, it } from 'vitest';
import { classifyImportXml } from '../../../../src/modules/xml-manager/application/import-service.js';
import { classifySchema } from '../../../../src/modules/xml-manager/sefaz/classify.js';

const NS = 'xmlns="http://www.portalfiscal.inf.br/nfe"';

describe('classifyImportXml', () => {
  it.each([
    [
      `<?xml version="1.0" encoding="UTF-8"?><nfeProc ${NS} versao="4.00"><NFe/><protNFe/></nfeProc>`,
      'procNFe_v4.00.xsd',
      'PROC_NFE',
    ],
    [`<procNFe ${NS}><NFe/></procNFe>`, 'procNFe_v4.00.xsd', 'PROC_NFE'],
    [`<resNFe ${NS} versao="1.01"><chNFe>1</chNFe></resNFe>`, 'resNFe_v1.01.xsd', 'RES_NFE'],
    [`<resEvento ${NS} versao="1.01"/>`, 'resEvento_v1.01.xsd', 'RES_EVENTO'],
    [
      `<procEventoNFe ${NS} versao="1.00"><evento/></procEventoNFe>`,
      'procEventoNFe_v1.00.xsd',
      'PROC_EVENTO',
    ],
    [
      `${String.fromCharCode(0xfeff)}<nfe:nfeProc xmlns:nfe="http://www.portalfiscal.inf.br/nfe" versao="4.00"/>`,
      'procNFe_v4.00.xsd',
      'PROC_NFE',
    ],
  ])('classifies %s', (xml, schema, docType) => {
    const r = classifyImportXml(xml);
    expect(r).toEqual({ kind: 'OK', schema });
    expect(classifySchema(schema)).toBe(docType);
  });

  it('skips unsupported documents', () => {
    expect(classifyImportXml('<cteProc versao="4.00"><CTe/></cteProc>')).toEqual({
      kind: 'SKIP',
      reason: 'UNSUPPORTED_TYPE',
    });
  });

  it.each(['', 'isto não é xml', '<nfeProc><NFe></nfeProc>'])('skips invalid XML %j', (xml) => {
    expect(classifyImportXml(xml)).toEqual({ kind: 'SKIP', reason: 'INVALID_XML' });
  });
});
