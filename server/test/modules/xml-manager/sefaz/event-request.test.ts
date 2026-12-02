// server/test/modules/xml-manager/sefaz/event-request.test.ts
import { describe, expect, it } from 'vitest';
import {
  type CienciaEventInput,
  MAX_EVENTS_PER_LOT,
  buildCienciaEvento,
  buildEnvEvento,
  formatDhEvento,
} from '../../../../src/modules/xml-manager/sefaz/event-request.js';
import { FIXTURE_CH_NFE, FIXTURE_DEST_CNPJ } from '../../../support/fixtures.js';

const INPUT: CienciaEventInput = {
  tpAmb: 1,
  cnpj: FIXTURE_DEST_CNPJ,
  chNFe: FIXTURE_CH_NFE,
  dhEvento: '2026-11-27T09:00:00-03:00',
};

describe('formatDhEvento', () => {
  it('formats in America/Sao_Paulo with the -03:00 offset', () => {
    expect(formatDhEvento(new Date('2026-11-27T12:00:00.000Z'))).toBe('2026-11-27T09:00:00-03:00');
  });

  it('uses the local date when UTC has already crossed midnight', () => {
    expect(formatDhEvento(new Date('2026-11-28T02:30:15.000Z'))).toBe('2026-11-27T23:30:15-03:00');
  });

  it('drops milliseconds', () => {
    expect(formatDhEvento(new Date('2026-11-27T12:00:00.999Z'))).toBe('2026-11-27T09:00:00-03:00');
  });
});

describe('buildCienciaEvento', () => {
  it('builds the unsigned evento exactly', () => {
    expect(buildCienciaEvento(INPUT)).toBe(
      '<evento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00">' +
        `<infEvento Id="ID210210${FIXTURE_CH_NFE}01">` +
        '<cOrgao>91</cOrgao><tpAmb>1</tpAmb><CNPJ>12345678000195</CNPJ>' +
        `<chNFe>${FIXTURE_CH_NFE}</chNFe>` +
        '<dhEvento>2026-11-27T09:00:00-03:00</dhEvento><tpEvento>210210</tpEvento>' +
        '<nSeqEvento>1</nSeqEvento><verEvento>1.00</verEvento>' +
        '<detEvento versao="1.00"><descEvento>Ciencia da Operacao</descEvento></detEvento>' +
        '</infEvento></evento>',
    );
  });

  it('uses a 54-character Id = "ID" + tpEvento + chNFe + nSeqEvento(2)', () => {
    const id = /Id="([^"]+)"/.exec(buildCienciaEvento(INPUT))?.[1];
    expect(id).toBe('ID2102103526111122233300018155001000482910112345678101');
    expect(id).toHaveLength(54);
  });

  it.each<[string, CienciaEventInput]>([
    ['invalid CNPJ', { ...INPUT, cnpj: '12345678000190' }],
    ['invalid chNFe', { ...INPUT, chNFe: '35261111222333000181550010004829101123456780' }],
    ['dhEvento without -hh:mm offset', { ...INPUT, dhEvento: '2026-11-27T12:00:00Z' }],
    ['tpAmb 3', { ...INPUT, tpAmb: 3 as 1 }],
  ])('rejects %s with RangeError', (_label, input) => {
    expect(() => buildCienciaEvento(input)).toThrow(RangeError);
  });
});

describe('buildEnvEvento', () => {
  const ev = (n: number) => `<evento versao="1.00">E${n}</evento>`;

  it('wraps signed eventos in envEvento versao 1.00 with idLote', () => {
    expect(buildEnvEvento('000000000000001', [ev(1), ev(2)])).toBe(
      '<envEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00">' +
        '<idLote>000000000000001</idLote>' +
        '<evento versao="1.00">E1</evento><evento versao="1.00">E2</evento>' +
        '</envEvento>',
    );
  });

  it('accepts exactly 20 events', () => {
    expect(MAX_EVENTS_PER_LOT).toBe(20);
    const xml = buildEnvEvento(
      '000000000000002',
      Array.from({ length: 20 }, (_, i) => ev(i)),
    );
    expect(xml.match(/<evento /g)).toHaveLength(20);
  });

  it.each([0, 21])('rejects a lot with %d events', (count) => {
    expect(() =>
      buildEnvEvento(
        '000000000000003',
        Array.from({ length: count }, (_, i) => ev(i)),
      ),
    ).toThrow(RangeError);
  });

  it.each(['1', '0000000000000001', 'abcdefghijklmno'])('rejects idLote %j', (idLote) => {
    expect(() => buildEnvEvento(idLote, [ev(1)])).toThrow(RangeError);
  });

  it('rejects an evento carrying an XML declaration', () => {
    expect(() => buildEnvEvento('000000000000004', [`<?xml version="1.0"?>${ev(1)}`])).toThrow(
      RangeError,
    );
  });
});
