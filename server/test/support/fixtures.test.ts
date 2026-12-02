// server/test/support/fixtures.test.ts
import { gunzipSync } from 'node:zlib';
import { XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import {
  FIXTURE_CH_NFE,
  FIXTURE_CH_NFE_2,
  buildRetDistDFeInt,
  gzipBase64,
  loadFixture,
} from './fixtures.js';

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

const DIST_RESPONSES: Array<[string, string]> = [
  ['ret-dist-138-batch.xml', '138'],
  ['ret-dist-137.xml', '137'],
  ['ret-dist-656.xml', '656'],
  ['ret-dist-108.xml', '108'],
  ['ret-dist-589.xml', '589'],
  ['ret-dist-593.xml', '593'],
  ['ret-cons-nsu-138.xml', '138'],
  ['ret-cons-nsu-137.xml', '137'],
];

describe('distribution response fixtures', () => {
  it.each(DIST_RESPONSES)('%s is well-formed after token expansion', (name) => {
    expect(XMLValidator.validate(loadFixture(name))).toBe(true);
  });

  it.each(DIST_RESPONSES)('%s carries cStat %s', (name, cStat) => {
    expect(loadFixture(name)).toContain(`<cStat>${cStat}</cStat>`);
  });

  it('ret-dist-138-batch.xml has 4 docZips, exactly one without NSU, ultNSU 4 < maxNSU 9', () => {
    const xml = loadFixture('ret-dist-138-batch.xml');
    expect(xml.match(/<docZip /g)).toHaveLength(4);
    expect(xml.match(/ NSU="/g)).toHaveLength(3);
    expect(xml).toContain('<ultNSU>000000000000004</ultNSU>');
    expect(xml).toContain('<maxNSU>000000000000009</maxNSU>');
    expect(xml).not.toContain('{{');
  });

  it('expands {{gzip:...}} into base64 that gunzips to the inner fixture', () => {
    const xml = loadFixture('ret-dist-138-batch.xml');
    const firstDocZip = /<docZip [^>]*>([^<]+)<\/docZip>/.exec(xml)?.[1] ?? '';
    expect(gunzipSync(Buffer.from(firstDocZip, 'base64')).toString('utf8')).toBe(
      loadFixture('doc-res-nfe.xml'),
    );
  });

  it('ret-dist-656.xml returns ultNSU 000000000000010', () => {
    expect(loadFixture('ret-dist-656.xml')).toContain('<ultNSU>000000000000010</ultNSU>');
  });
});

const EVENT_AND_SOAP = [
  'ret-evento-135.xml',
  'ret-evento-573.xml',
  'soap-ret-dist-137.xml',
  'soap-ret-env-evento-135.xml',
  'soap-fault.xml',
];

describe('event and SOAP fixtures', () => {
  it.each(EVENT_AND_SOAP)('%s is well-formed', (name) => {
    expect(XMLValidator.validate(loadFixture(name))).toBe(true);
  });

  it('ret-evento-135.xml has two registered events with protocols', () => {
    const xml = loadFixture('ret-evento-135.xml');
    expect(xml.match(/<retEvento /g)).toHaveLength(2);
    expect(xml).toContain('<nProt>891260000012345</nProt>');
    expect(xml).toContain(`<chNFe>${FIXTURE_CH_NFE_2}</chNFe>`);
  });

  it('ret-evento-573.xml is a duplicate without protocol', () => {
    const xml = loadFixture('ret-evento-573.xml');
    expect(xml).toContain('<cStat>573</cStat>');
    expect(xml).not.toContain('<nProt>');
  });

  it('soap-fault.xml is a SOAP 1.2 fault', () => {
    expect(loadFixture('soap-fault.xml')).toContain('<soap:Fault>');
  });
});
