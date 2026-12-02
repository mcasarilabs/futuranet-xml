// server/test/modules/xml-manager/sefaz/metadata.test.ts
import { describe, expect, it } from 'vitest';
import {
  emptyMetadata,
  extractMetadata,
} from '../../../../src/modules/xml-manager/sefaz/metadata.js';
import { SefazResponseFormatError } from '../../../../src/modules/xml-manager/sefaz/xml-parser.js';
import { FIXTURE_CH_NFE, FIXTURE_DEST_CNPJ, loadFixture } from '../../../support/fixtures.js';

const OTHER_CNPJ = '11444777000161';

describe('extractMetadata RES_NFE', () => {
  const xml = loadFixture('doc-res-nfe.xml');

  it('extracts every summary field; cnpjDest is the interested party', () => {
    expect(extractMetadata('RES_NFE', xml, FIXTURE_DEST_CNPJ)).toEqual({
      chNFe: FIXTURE_CH_NFE,
      cnpjEmit: '11222333000181',
      cpfEmit: null,
      emitName: 'FORNECEDOR EXEMPLO LTDA',
      emitIe: '123456789110',
      cnpjDest: FIXTURE_DEST_CNPJ,
      dhEmi: new Date('2026-11-20T13:15:30.000Z'),
      tpNf: 1,
      vNf: '1234.56',
      cSitNfe: 1,
      nProt: '135260000123456',
      dhRecbto: new Date('2026-11-20T13:16:02.000Z'),
      tpEvento: null,
      nSeqEvento: null,
      xEvento: null,
      nNf: '482910',
      serie: '1',
    });
  });

  it('always sets cnpjDest = interestedCnpj (resNFe has no dest group)', () => {
    expect(extractMetadata('RES_NFE', xml, OTHER_CNPJ).cnpjDest).toBe(OTHER_CNPJ);
  });

  it('reads a CPF emitter', () => {
    const m = extractMetadata(
      'RES_NFE',
      xml.replace('<CNPJ>11222333000181</CNPJ>', '<CPF>12345678909</CPF>'),
      FIXTURE_DEST_CNPJ,
    );
    expect(m.cnpjEmit).toBeNull();
    expect(m.cpfEmit).toBe('12345678909');
  });

  it('keeps vNF as the decimal string from the XML', () => {
    const m = extractMetadata(
      'RES_NFE',
      xml.replace('<vNF>1234.56</vNF>', '<vNF>0.10</vNF>'),
      FIXTURE_DEST_CNPJ,
    );
    expect(m.vNf).toBe('0.10');
  });

  it('parses dates with their UTC offset', () => {
    const m = extractMetadata(
      'RES_NFE',
      xml.replace('2026-11-20T10:15:30-03:00', '2026-11-20T10:15:30-02:00'),
      FIXTURE_DEST_CNPJ,
    );
    expect(m.dhEmi?.toISOString()).toBe('2026-11-20T12:15:30.000Z');
  });

  it('throws SefazResponseFormatError when the root does not match the doc type', () => {
    expect(() =>
      extractMetadata('RES_NFE', loadFixture('doc-proc-nfe.xml'), FIXTURE_DEST_CNPJ),
    ).toThrow(SefazResponseFormatError);
  });
});

describe('extractMetadata UNKNOWN', () => {
  it('returns empty metadata without parsing', () => {
    expect(extractMetadata('UNKNOWN', '<whatever/>', FIXTURE_DEST_CNPJ)).toEqual(emptyMetadata());
  });

  it('emptyMetadata has all 17 fields set to null', () => {
    const m = emptyMetadata();
    expect(Object.keys(m)).toHaveLength(17);
    expect(Object.values(m).every((v) => v === null)).toBe(true);
  });
});

describe('extractMetadata PROC_NFE', () => {
  const xml = loadFixture('doc-proc-nfe.xml');

  it('extracts ide/emit/dest/total/protNFe; cnpjDest comes from the XML', () => {
    expect(extractMetadata('PROC_NFE', xml, OTHER_CNPJ)).toEqual({
      chNFe: FIXTURE_CH_NFE,
      cnpjEmit: '11222333000181',
      cpfEmit: null,
      emitName: 'FORNECEDOR EXEMPLO LTDA',
      emitIe: '123456789110',
      cnpjDest: FIXTURE_DEST_CNPJ,
      dhEmi: new Date('2026-11-20T13:15:30.000Z'),
      tpNf: 1,
      vNf: '1234.56',
      cSitNfe: 1,
      nProt: '135260000123456',
      dhRecbto: new Date('2026-11-20T13:16:02.000Z'),
      tpEvento: null,
      nSeqEvento: null,
      xEvento: null,
      nNf: '482910',
      serie: '1',
    });
  });

  it('returns cnpjDest null when the recipient is a CPF', () => {
    const m = extractMetadata(
      'PROC_NFE',
      xml.replace(/<dest>\s*<CNPJ>12345678000195<\/CNPJ>/, '<dest><CPF>12345678909</CPF>'),
      FIXTURE_DEST_CNPJ,
    );
    expect(m.cnpjDest).toBeNull();
  });

  it.each([
    ['150', 1],
    ['110', 2],
    ['302', 2],
    ['204', null],
  ])('maps protNFe cStat %s to cSitNfe %s', (cStat, expected) => {
    const m = extractMetadata(
      'PROC_NFE',
      xml.replace('<cStat>100</cStat>', `<cStat>${cStat}</cStat>`),
      FIXTURE_DEST_CNPJ,
    );
    expect(m.cSitNfe).toBe(expected);
  });

  it('falls back to infNFe Id for chNFe when protNFe is missing', () => {
    const m = extractMetadata(
      'PROC_NFE',
      xml.replace(/<protNFe[\s\S]*<\/protNFe>/, ''),
      FIXTURE_DEST_CNPJ,
    );
    expect(m.chNFe).toBe(FIXTURE_CH_NFE);
    expect(m.nProt).toBeNull();
    expect(m.cSitNfe).toBeNull();
  });
});

describe('extractMetadata RES_EVENTO', () => {
  const xml = loadFixture('doc-res-evento-110111.xml');

  it('extracts the event summary; dhEmi is dhEvento', () => {
    expect(extractMetadata('RES_EVENTO', xml, FIXTURE_DEST_CNPJ)).toEqual({
      chNFe: FIXTURE_CH_NFE,
      cnpjEmit: '11222333000181',
      cpfEmit: null,
      emitName: null,
      emitIe: null,
      cnpjDest: null,
      dhEmi: new Date('2026-11-21T12:00:00.000Z'),
      tpNf: null,
      vNf: null,
      cSitNfe: null,
      nProt: '135260000234567',
      dhRecbto: new Date('2026-11-21T12:00:05.000Z'),
      tpEvento: '110111',
      nSeqEvento: 1,
      xEvento: 'Cancelamento',
      nNf: null,
      serie: null,
    });
  });

  it('reads a CPF author', () => {
    const m = extractMetadata(
      'RES_EVENTO',
      xml.replace('<CNPJ>11222333000181</CNPJ>', '<CPF>12345678909</CPF>'),
      FIXTURE_DEST_CNPJ,
    );
    expect(m.cnpjEmit).toBeNull();
    expect(m.cpfEmit).toBe('12345678909');
  });
});

describe('extractMetadata PROC_EVENTO', () => {
  const xml = loadFixture('doc-proc-evento-110111.xml');

  it('uses retEvento for protocol, registration date, xEvento and CNPJDest', () => {
    expect(extractMetadata('PROC_EVENTO', xml, OTHER_CNPJ)).toEqual({
      chNFe: FIXTURE_CH_NFE,
      cnpjEmit: '11222333000181',
      cpfEmit: null,
      emitName: null,
      emitIe: null,
      cnpjDest: FIXTURE_DEST_CNPJ,
      dhEmi: new Date('2026-11-21T12:00:00.000Z'),
      tpNf: null,
      vNf: null,
      cSitNfe: null,
      nProt: '135260000234567',
      dhRecbto: new Date('2026-11-21T12:00:05.000Z'),
      tpEvento: '110111',
      nSeqEvento: 1,
      xEvento: 'Cancelamento registrado',
      nNf: null,
      serie: null,
    });
  });

  it('falls back to detEvento/descEvento when retEvento has no xEvento', () => {
    const m = extractMetadata(
      'PROC_EVENTO',
      xml.replace('<xEvento>Cancelamento registrado</xEvento>', ''),
      FIXTURE_DEST_CNPJ,
    );
    expect(m.xEvento).toBe('Cancelamento');
  });
});
