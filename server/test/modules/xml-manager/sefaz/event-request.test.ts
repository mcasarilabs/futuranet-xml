// server/test/modules/xml-manager/sefaz/event-request.test.ts
import { describe, expect, it } from 'vitest';
import {
  type CienciaEventInput,
  buildCienciaEvento,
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
