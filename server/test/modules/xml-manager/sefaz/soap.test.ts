// server/test/modules/xml-manager/sefaz/soap.test.ts
import { describe, expect, it } from 'vitest';
import {
  DIST_SOAP_ACTION,
  EVENT_SOAP_ACTION,
  SoapFaultError,
  extractSoapResult,
  wrapDistSoap,
  wrapEventSoap,
} from '../../../../src/modules/xml-manager/sefaz/soap.js';
import { SefazResponseFormatError } from '../../../../src/modules/xml-manager/sefaz/xml-parser.js';
import {
  buildRetDistDFeInt,
  distSoapBody,
  loadFixture,
  sefazResponseFixture,
  soapResponse,
} from '../../../support/fixtures.js';

describe('SOAP actions', () => {
  it('match the SEFAZ WSDL operations', () => {
    expect(DIST_SOAP_ACTION).toBe(
      'http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse',
    );
    expect(EVENT_SOAP_ACTION).toBe(
      'http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEvento',
    );
  });
});

describe('wrapDistSoap', () => {
  it('wraps distDFeInt in a SOAP 1.2 nfeDistDFeInteresse/nfeDadosMsg envelope', () => {
    expect(wrapDistSoap('<distDFeInt/>')).toBe(
      '<?xml version="1.0" encoding="utf-8"?>' +
        '<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>' +
        '<nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe">' +
        '<nfeDadosMsg><distDFeInt/></nfeDadosMsg></nfeDistDFeInteresse></soap12:Body></soap12:Envelope>',
    );
  });
});

describe('wrapEventSoap', () => {
  it('wraps envEvento in a SOAP 1.2 nfeDadosMsg of NFeRecepcaoEvento4', () => {
    expect(wrapEventSoap('<envEvento/>')).toBe(
      '<?xml version="1.0" encoding="utf-8"?>' +
        '<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>' +
        '<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4"><envEvento/></nfeDadosMsg>' +
        '</soap12:Body></soap12:Envelope>',
    );
  });

  it('refuses payloads that carry an XML declaration (would be rejected by SEFAZ)', () => {
    expect(() => wrapEventSoap('<?xml version="1.0"?><envEvento/>')).toThrow();
    expect(() => wrapDistSoap('<?xml version="1.0"?><distDFeInt/>')).toThrow();
  });
});

describe('extractSoapResult', () => {
  it('returns the retDistDFeInt element of a SEFAZ SOAP response', () => {
    const inner = extractSoapResult(loadFixture('soap-ret-dist-137.xml'), 'retDistDFeInt');
    expect(inner.startsWith('<retDistDFeInt ')).toBe(true);
    expect(inner.endsWith('</retDistDFeInt>')).toBe(true);
    expect(inner).toContain('<cStat>137</cStat>');
  });

  it('returns the retEnvEvento element of an event SOAP response', () => {
    const inner = extractSoapResult(loadFixture('soap-ret-env-evento-135.xml'), 'retEnvEvento');
    expect(inner.startsWith('<retEnvEvento ')).toBe(true);
    expect(inner.match(/<retEvento /g)).toHaveLength(2);
  });

  it('finds the result element even when it carries a namespace prefix', () => {
    const soap =
      '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><s:Body><r>' +
      '<nfe:retDistDFeInt xmlns:nfe="http://www.portalfiscal.inf.br/nfe" versao="1.01"><nfe:cStat>137</nfe:cStat></nfe:retDistDFeInt>' +
      '</r></s:Body></s:Envelope>';
    expect(extractSoapResult(soap, 'retDistDFeInt')).toBe(
      '<nfe:retDistDFeInt xmlns:nfe="http://www.portalfiscal.inf.br/nfe" versao="1.01"><nfe:cStat>137</nfe:cStat></nfe:retDistDFeInt>',
    );
  });

  it('throws SoapFaultError with code and reason for a SOAP fault', () => {
    let caught: unknown;
    try {
      extractSoapResult(loadFixture('soap-fault.xml'), 'retDistDFeInt');
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SoapFaultError);
    const fault = caught as SoapFaultError;
    expect(fault.code).toBe('soap:Receiver');
    expect(fault.reason).toContain('Server was unable to process request. --->');
  });

  it('throws SefazResponseFormatError when neither result nor fault is present', () => {
    expect(() => extractSoapResult('<html>Bad gateway</html>', 'retDistDFeInt')).toThrow(
      SefazResponseFormatError,
    );
  });

  it('distSoapBody wraps buildRetDistDFeInt in a SOAP envelope that extractSoapResult unwraps', () => {
    const opts = { cStat: '137', ultNsu: 12, maxNsu: 12 };
    expect(extractSoapResult(distSoapBody(opts), 'retDistDFeInt')).toBe(buildRetDistDFeInt(opts));
  });

  it('sefazResponseFixture wraps a stored inner fixture for the requested service', () => {
    const inner = loadFixture('ret-dist-656.xml').trim();
    expect(extractSoapResult(sefazResponseFixture('ret-dist-656.xml'), 'retDistDFeInt')).toBe(
      inner,
    );
  });

  it('round-trips with the soapResponse test helper', () => {
    const inner = loadFixture('ret-dist-137.xml').trim();
    expect(extractSoapResult(soapResponse(inner, 'DIST'), 'retDistDFeInt')).toBe(inner);
  });
});
