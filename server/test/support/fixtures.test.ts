// server/test/support/fixtures.test.ts
import { gunzipSync } from 'node:zlib';
import { XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import { FIXTURE_CH_NFE, buildRetDistDFeInt, gzipBase64, loadFixture } from './fixtures.js';

const INNER_DOCS = [
  'doc-res-nfe.xml',
  'doc-proc-nfe.xml',
  'doc-res-evento-110111.xml',
  'doc-proc-evento-110111.xml',
];

describe('inner document fixtures', () => {
  it.each(INNER_DOCS)('%s is well-formed XML', (name) => {
    expect(XMLValidator.validate(loadFixture(name))).toBe(true);
  });

  it.each(INNER_DOCS)('%s refers to FIXTURE_CH_NFE', (name) => {
    expect(loadFixture(name)).toContain(`<chNFe>${FIXTURE_CH_NFE}</chNFe>`);
  });
});

describe('gzipBase64', () => {
  it('produces base64 that gunzips back to the same UTF-8 text', () => {
    const xml = '<xNome>AÇÚCAR SÃO JOÃO</xNome>';
    expect(gunzipSync(Buffer.from(gzipBase64(xml), 'base64')).toString('utf8')).toBe(xml);
  });
});

describe('loadFixture', () => {
  it('throws for a missing fixture', () => {
    expect(() => loadFixture('does-not-exist.xml')).toThrow();
  });
});

describe('buildRetDistDFeInt', () => {
  it('renders header, NSUs and docZips (NSU attribute omitted when nsu is null)', () => {
    const xml = buildRetDistDFeInt({
      cStat: '138',
      ultNsu: 4,
      maxNsu: 9,
      docs: [
        { nsu: 1, schema: 'resNFe_v1.01.xsd', xml: '<a/>' },
        { nsu: null, schema: 'resEvento_v1.01.xsd', base64: 'not-base64!!' },
      ],
    });
    expect(xml).toBe(
      '<retDistDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">' +
        '<tpAmb>1</tpAmb><verAplic>1.7.6</verAplic><cStat>138</cStat>' +
        '<xMotivo>Documento(s) localizado(s)</xMotivo><dhResp>2026-11-27T09:00:00-03:00</dhResp>' +
        '<ultNSU>000000000000004</ultNSU><maxNSU>000000000000009</maxNSU><loteDistDFeInt>' +
        `<docZip NSU="000000000000001" schema="resNFe_v1.01.xsd">${gzipBase64('<a/>')}</docZip>` +
        '<docZip schema="resEvento_v1.01.xsd">not-base64!!</docZip>' +
        '</loteDistDFeInt></retDistDFeInt>',
    );
  });

  it('omits ultNSU, maxNSU and loteDistDFeInt when not given', () => {
    const xml = buildRetDistDFeInt({ cStat: '108' });
    expect(xml).not.toContain('<ultNSU>');
    expect(xml).not.toContain('<maxNSU>');
    expect(xml).not.toContain('<loteDistDFeInt>');
    expect(xml).toContain('<xMotivo>Servico Paralisado Momentaneamente (curto prazo)</xMotivo>');
  });

  it('honours tpAmb, xMotivo and dhResp overrides', () => {
    const xml = buildRetDistDFeInt({
      cStat: '999',
      tpAmb: 2,
      xMotivo: 'Rejeicao: teste',
      dhResp: '2026-11-28T10:00:00-03:00',
    });
    expect(xml).toContain('<tpAmb>2</tpAmb>');
    expect(xml).toContain('<xMotivo>Rejeicao: teste</xMotivo>');
    expect(xml).toContain('<dhResp>2026-11-28T10:00:00-03:00</dhResp>');
  });
});
