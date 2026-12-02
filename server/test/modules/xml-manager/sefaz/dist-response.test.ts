// server/test/modules/xml-manager/sefaz/dist-response.test.ts
import { describe, expect, it } from 'vitest';
import { parseRetDistDFeInt } from '../../../../src/modules/xml-manager/sefaz/dist-response.js';
import { extractSoapResult } from '../../../../src/modules/xml-manager/sefaz/soap.js';
import { SefazResponseFormatError } from '../../../../src/modules/xml-manager/sefaz/xml-parser.js';
import { buildRetDistDFeInt, gzipBase64, loadFixture } from '../../../support/fixtures.js';

describe('parseRetDistDFeInt', () => {
  it('parses a 137 response', () => {
    expect(parseRetDistDFeInt(loadFixture('ret-dist-137.xml'))).toEqual({
      tpAmb: 1,
      verAplic: '1.7.6',
      cStat: '137',
      xMotivo: 'Nenhum documento localizado',
      dhResp: '2026-11-27T09:00:00-03:00',
      ultNsu: 9,
      maxNsu: 9,
      docs: [],
    });
  });

  it('parses a 656 response with ultNSU 10', () => {
    const r = parseRetDistDFeInt(loadFixture('ret-dist-656.xml'));
    expect(r.cStat).toBe('656');
    expect(r.ultNsu).toBe(10);
    expect(r.maxNsu).toBe(10);
  });

  it('returns null ultNsu/maxNsu when SEFAZ omits them (108)', () => {
    const r = parseRetDistDFeInt(loadFixture('ret-dist-108.xml'));
    expect(r.ultNsu).toBeNull();
    expect(r.maxNsu).toBeNull();
  });

  it('parses the 138 batch with all four docZips in order', () => {
    const r = parseRetDistDFeInt(loadFixture('ret-dist-138-batch.xml'));
    expect(r.docs.map((d) => d.nsu)).toEqual([1, 2, null, 4]);
    expect(r.docs.map((d) => d.schema)).toEqual([
      'resNFe_v1.01.xsd',
      'procNFe_v4.00.xsd',
      'resEvento_v1.01.xsd',
      'procEventoNFe_v1.00.xsd',
    ]);
    expect(r.docs[0]?.base64).toBe(gzipBase64(loadFixture('doc-res-nfe.xml')));
    expect(r.ultNsu).toBe(4);
    expect(r.maxNsu).toBe(9);
  });

  it('Review Focus 3: a docZip WITHOUT the NSU attribute parses with nsu=null and the batch is kept', () => {
    const xml = buildRetDistDFeInt({
      cStat: '138',
      ultNsu: 7,
      maxNsu: 7,
      docs: [
        { nsu: 6, schema: 'resNFe_v1.01.xsd', xml: loadFixture('doc-res-nfe.xml') },
        { nsu: null, schema: 'resEvento_v1.01.xsd', xml: loadFixture('doc-res-evento-110111.xml') },
      ],
    });
    const r = parseRetDistDFeInt(xml);
    expect(r.docs).toEqual([
      { nsu: 6, schema: 'resNFe_v1.01.xsd', base64: gzipBase64(loadFixture('doc-res-nfe.xml')) },
      {
        nsu: null,
        schema: 'resEvento_v1.01.xsd',
        base64: gzipBase64(loadFixture('doc-res-evento-110111.xml')),
      },
    ]);
    expect(r.ultNsu).toBe(7);
  });

  it('keeps corrupt docZip content raw (decoding is not the parser’s job)', () => {
    const xml = buildRetDistDFeInt({
      cStat: '138',
      ultNsu: 3,
      maxNsu: 3,
      docs: [{ nsu: 3, schema: 'resNFe_v1.01.xsd', base64: 'not-base64!!' }],
    });
    expect(parseRetDistDFeInt(xml).docs).toEqual([
      { nsu: 3, schema: 'resNFe_v1.01.xsd', base64: 'not-base64!!' },
    ]);
  });

  it('is namespace-agnostic (prefixed tags, single docZip)', () => {
    const xml =
      '<nfe:retDistDFeInt xmlns:nfe="http://www.portalfiscal.inf.br/nfe" versao="1.01">' +
      '<nfe:tpAmb>2</nfe:tpAmb><nfe:verAplic>1.7.6</nfe:verAplic><nfe:cStat>138</nfe:cStat>' +
      '<nfe:xMotivo>Documento(s) localizado(s)</nfe:xMotivo><nfe:dhResp>2026-11-27T09:00:00-03:00</nfe:dhResp>' +
      '<nfe:ultNSU>000000000000005</nfe:ultNSU><nfe:maxNSU>000000000000005</nfe:maxNSU>' +
      '<nfe:loteDistDFeInt><nfe:docZip NSU="000000000000005" schema="resNFe_v1.01.xsd">AAAA</nfe:docZip></nfe:loteDistDFeInt>' +
      '</nfe:retDistDFeInt>';
    const r = parseRetDistDFeInt(xml);
    expect(r.tpAmb).toBe(2);
    expect(r.docs).toEqual([{ nsu: 5, schema: 'resNFe_v1.01.xsd', base64: 'AAAA' }]);
  });

  it('parses the result extracted from a SOAP envelope', () => {
    const inner = extractSoapResult(loadFixture('soap-ret-dist-137.xml'), 'retDistDFeInt');
    expect(parseRetDistDFeInt(inner).cStat).toBe('137');
  });

  it.each([
    ['missing root element', '<foo><cStat>137</cStat></foo>'],
    ['missing cStat', '<retDistDFeInt versao="1.01"><tpAmb>1</tpAmb></retDistDFeInt>'],
  ])('throws SefazResponseFormatError for %s', (_label, xml) => {
    expect(() => parseRetDistDFeInt(xml)).toThrow(SefazResponseFormatError);
  });

  it('throws SefazResponseFormatError for tpAmb outside 1|2', () => {
    expect(() =>
      parseRetDistDFeInt(
        buildRetDistDFeInt({ cStat: '137' }).replace('<tpAmb>1</tpAmb>', '<tpAmb>3</tpAmb>'),
      ),
    ).toThrow(SefazResponseFormatError);
  });
});
