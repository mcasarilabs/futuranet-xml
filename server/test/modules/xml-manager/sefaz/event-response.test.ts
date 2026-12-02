// server/test/modules/xml-manager/sefaz/event-response.test.ts
import { describe, expect, it } from 'vitest';
import { parseRetEnvEvento } from '../../../../src/modules/xml-manager/sefaz/event-response.js';
import { extractSoapResult } from '../../../../src/modules/xml-manager/sefaz/soap.js';
import { SefazResponseFormatError } from '../../../../src/modules/xml-manager/sefaz/xml-parser.js';
import { FIXTURE_CH_NFE, FIXTURE_CH_NFE_2, loadFixture } from '../../../support/fixtures.js';

describe('parseRetEnvEvento', () => {
  it('parses a processed lot with two registered events', () => {
    expect(parseRetEnvEvento(loadFixture('ret-evento-135.xml'))).toEqual({
      cStat: '128',
      xMotivo: 'Lote de evento processado',
      events: [
        {
          cStat: '135',
          xMotivo: 'Evento registrado e vinculado a NF-e',
          chNFe: FIXTURE_CH_NFE,
          tpEvento: '210210',
          nSeqEvento: 1,
          nProt: '891260000012345',
        },
        {
          cStat: '135',
          xMotivo: 'Evento registrado e vinculado a NF-e',
          chNFe: FIXTURE_CH_NFE_2,
          tpEvento: '210210',
          nSeqEvento: 1,
          nProt: '891260000012346',
        },
      ],
    });
  });

  it('parses a duplicate (573) with nProt null', () => {
    expect(parseRetEnvEvento(loadFixture('ret-evento-573.xml')).events).toEqual([
      {
        cStat: '573',
        xMotivo: 'Rejeicao: Duplicidade de evento',
        chNFe: FIXTURE_CH_NFE,
        tpEvento: '210210',
        nSeqEvento: 1,
        nProt: null,
      },
    ]);
  });

  it('parses the result extracted from the SOAP envelope', () => {
    const inner = extractSoapResult(loadFixture('soap-ret-env-evento-135.xml'), 'retEnvEvento');
    expect(parseRetEnvEvento(inner).events).toHaveLength(2);
  });

  it('returns no events for a lot-level rejection (e.g. 656)', () => {
    const xml =
      '<retEnvEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><idLote>000000000000001</idLote>' +
      '<tpAmb>1</tpAmb><verAplic>AN_1.5.0</verAplic><cOrgao>91</cOrgao><cStat>656</cStat>' +
      '<xMotivo>Rejeicao: Consumo Indevido</xMotivo></retEnvEvento>';
    expect(parseRetEnvEvento(xml)).toEqual({
      cStat: '656',
      xMotivo: 'Rejeicao: Consumo Indevido',
      events: [],
    });
  });

  it('is namespace-agnostic', () => {
    const xml =
      '<n:retEnvEvento xmlns:n="http://www.portalfiscal.inf.br/nfe" versao="1.00"><n:cStat>128</n:cStat><n:xMotivo>ok</n:xMotivo>' +
      `<n:retEvento versao="1.00"><n:infEvento><n:cStat>135</n:cStat><n:xMotivo>ok</n:xMotivo><n:chNFe>${FIXTURE_CH_NFE}</n:chNFe>` +
      '<n:tpEvento>210210</n:tpEvento><n:nSeqEvento>1</n:nSeqEvento><n:nProt>891260000099999</n:nProt></n:infEvento></n:retEvento></n:retEnvEvento>';
    expect(parseRetEnvEvento(xml).events[0]?.nProt).toBe('891260000099999');
  });

  it('throws SefazResponseFormatError when cStat is missing', () => {
    expect(() => parseRetEnvEvento('<retEnvEvento versao="1.00"/>')).toThrow(
      SefazResponseFormatError,
    );
  });
});
