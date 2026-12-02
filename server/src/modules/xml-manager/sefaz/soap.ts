import { SefazResponseFormatError, parseSefazXml, textOf } from './xml-parser.js';

export const DIST_SOAP_ACTION =
  'http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse';
export const EVENT_SOAP_ACTION =
  'http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEvento';

const XML_DECLARATION = '<?xml version="1.0" encoding="utf-8"?>';
const ENVELOPE_OPEN = '<soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope">';

/** A SOAP <Fault> returned instead of a result element. */
export class SoapFaultError extends Error {
  override name = 'SoapFaultError';

  constructor(
    readonly code: string,
    readonly reason: string,
  ) {
    super(`SOAP fault ${code}: ${reason}`);
  }
}

function assertNoXmlDeclaration(payload: string): void {
  if (payload.trim().startsWith('<?xml')) {
    throw new Error('SOAP payload must not contain an XML declaration');
  }
}

export function wrapDistSoap(distDFeIntXml: string): string {
  assertNoXmlDeclaration(distDFeIntXml);
  return (
    XML_DECLARATION +
    ENVELOPE_OPEN +
    '<soap12:Body>' +
    '<nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe">' +
    `<nfeDadosMsg>${distDFeIntXml}</nfeDadosMsg></nfeDistDFeInteresse>` +
    '</soap12:Body></soap12:Envelope>'
  );
}

export function wrapEventSoap(envEventoXml: string): string {
  assertNoXmlDeclaration(envEventoXml);
  return (
    XML_DECLARATION +
    ENVELOPE_OPEN +
    '<soap12:Body>' +
    '<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4">' +
    `${envEventoXml}</nfeDadosMsg>` +
    '</soap12:Body></soap12:Envelope>'
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

/**
 * Returns the result element (as the original substring) of a SEFAZ SOAP response.
 * Throws SoapFaultError for a SOAP fault, SefazResponseFormatError when neither is present.
 */
export function extractSoapResult(
  soapXml: string,
  resultLocalName: 'retDistDFeInt' | 'retEnvEvento',
): string {
  const name = resultLocalName;
  const resultPattern = new RegExp(
    `<(?:[A-Za-z_][\\w.-]*:)?${name}(?:\\s[^>]*)?>[\\s\\S]*?</(?:[A-Za-z_][\\w.-]*:)?${name}>`,
  );
  const match = resultPattern.exec(soapXml);
  if (match) return match[0];

  if (/<(?:[\w.-]+:)?Fault[\s>]/.test(soapXml)) {
    const root = parseSefazXml(soapXml);
    const fault = asRecord(asRecord(asRecord(root.Envelope)?.Body)?.Fault);
    const code = textOf(asRecord(fault?.Code)?.Value) ?? textOf(fault?.faultcode) ?? 'unknown';
    const reason = textOf(asRecord(fault?.Reason)?.Text) ?? textOf(fault?.faultstring) ?? '';
    throw new SoapFaultError(code, reason);
  }

  throw new SefazResponseFormatError(`${name} not found in SOAP response`);
}
