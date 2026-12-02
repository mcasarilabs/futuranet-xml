// server/test/modules/xml-manager/sefaz/endpoints.test.ts
import { describe, expect, it } from 'vitest';
import { sefazUrl } from '../../../../src/modules/xml-manager/sefaz/endpoints.js';
import { testConfig } from '../../../support/config.js';

describe('sefazUrl', () => {
  const config = testConfig();

  it.each([
    ['DIST', 1, 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx'],
    ['DIST', 2, 'https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx'],
    ['EVENT', 1, 'https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx'],
    ['EVENT', 2, 'https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx'],
  ] as const)('%s tpAmb %d -> %s', (service, tpAmb, url) => {
    expect(sefazUrl(config, service, tpAmb)).toBe(url);
  });

  it('reads the URL from configuration', () => {
    const custom = testConfig({
      sefazUrls: { ...config.sefazUrls, eventHom: 'https://sefaz.test/evento' },
    });
    expect(sefazUrl(custom, 'EVENT', 2)).toBe('https://sefaz.test/evento');
  });
});
