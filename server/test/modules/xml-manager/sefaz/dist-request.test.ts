// server/test/modules/xml-manager/sefaz/dist-request.test.ts
import { describe, expect, it } from 'vitest';
import {
  type DistRequest,
  MAX_REQUEST_BYTES,
  RequestTooLargeError,
  assertRequestSize,
  buildDistDFeInt,
} from '../../../../src/modules/xml-manager/sefaz/dist-request.js';
import { FIXTURE_CH_NFE, FIXTURE_DEST_CNPJ } from '../../../support/fixtures.js';

const HEAD =
  '<distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">' +
  '<tpAmb>1</tpAmb><cUFAutor>35</cUFAutor><CNPJ>12345678000195</CNPJ>';

const DIST: DistRequest = {
  tpAmb: 1,
  cUFAutor: 35,
  cnpj: FIXTURE_DEST_CNPJ,
  query: { kind: 'DIST_NSU', ultNsu: 0 },
};
const CONS: DistRequest = { ...DIST, query: { kind: 'CONS_NSU', nsu: 10 } };
const CHAVE: DistRequest = {
  ...DIST,
  tpAmb: 2,
  query: { kind: 'CONS_CH_NFE', chNFe: FIXTURE_CH_NFE },
};

describe('buildDistDFeInt', () => {
  it('builds distNSU', () => {
    expect(buildDistDFeInt(DIST)).toBe(
      `${HEAD}<distNSU><ultNSU>000000000000000</ultNSU></distNSU></distDFeInt>`,
    );
  });

  it('builds consNSU', () => {
    expect(buildDistDFeInt(CONS)).toBe(
      `${HEAD}<consNSU><NSU>000000000000010</NSU></consNSU></distDFeInt>`,
    );
  });

  it('builds consChNFe (homologation)', () => {
    expect(buildDistDFeInt(CHAVE)).toBe(
      '<distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">' +
        '<tpAmb>2</tpAmb><cUFAutor>35</cUFAutor><CNPJ>12345678000195</CNPJ>' +
        `<consChNFe><chNFe>${FIXTURE_CH_NFE}</chNFe></consChNFe></distDFeInt>`,
    );
  });

  it.each([DIST, CONS, CHAVE])(
    'has no XML declaration, no prefixes and fits 10 240 bytes (%#)',
    (req) => {
      const xml = buildDistDFeInt(req);
      expect(xml.startsWith('<?xml')).toBe(false);
      expect(xml).not.toMatch(/<\/?[A-Za-z_][\w.-]*:/);
      expect(Buffer.byteLength(xml, 'utf8')).toBeLessThanOrEqual(MAX_REQUEST_BYTES);
    },
  );

  it.each<[string, DistRequest]>([
    ['invalid CNPJ', { ...DIST, cnpj: '12345678000190' }],
    ['unknown cUFAutor', { ...DIST, cUFAutor: 99 }],
    ['tpAmb 3', { ...DIST, tpAmb: 3 as 1 }],
    [
      'chNFe with wrong DV',
      {
        ...DIST,
        query: { kind: 'CONS_CH_NFE', chNFe: '35261111222333000181550010004829101123456780' },
      },
    ],
    ['negative ultNSU', { ...DIST, query: { kind: 'DIST_NSU', ultNsu: -1 } }],
  ])('rejects %s with RangeError', (_label, req) => {
    expect(() => buildDistDFeInt(req)).toThrow(RangeError);
  });
});

describe('assertRequestSize', () => {
  it('MAX_REQUEST_BYTES is 10 240 (cStat 214 guard)', () => {
    expect(MAX_REQUEST_BYTES).toBe(10_240);
  });

  it('accepts exactly 10 240 bytes', () => {
    expect(() => assertRequestSize('a'.repeat(10_240))).not.toThrow();
  });

  it('rejects 10 241 bytes with RequestTooLargeError carrying the size', () => {
    let caught: unknown;
    try {
      assertRequestSize('a'.repeat(10_241));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(RequestTooLargeError);
    expect((caught as RequestTooLargeError).bytes).toBe(10_241);
  });

  it('counts UTF-8 bytes, not characters', () => {
    expect(() => assertRequestSize('é'.repeat(5_121))).toThrow(RequestTooLargeError);
  });
});
