import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { formatNsu } from '../../src/modules/xml-manager/domain/nsu.js';

export const FIXTURE_CH_NFE = '35261111222333000181550010004829101123456781';
export const FIXTURE_CH_NFE_2 = '35261111222333000181550010004829111876543212';
export const FIXTURE_EMIT_CNPJ = '11222333000181';
export const FIXTURE_DEST_CNPJ = '12345678000195';

const FIXTURE_DIR = new URL('../fixtures/sefaz/', import.meta.url);

export function gzipBase64(xml: string): string {
  return gzipSync(Buffer.from(xml, 'utf8')).toString('base64');
}

/**
 * Reads server/test/fixtures/sefaz/<name> as UTF-8; throws when it does not exist.
 * Tokens `{{gzip:<other fixture>}}` are expanded (one level) into gzip+base64 of that fixture.
 */
export function loadFixture(name: string): string {
  const content = readFileSync(new URL(name, FIXTURE_DIR), 'utf8');
  return content.replace(/\{\{gzip:([\w.-]+)\}\}/g, (_match, file: string) =>
    gzipBase64(loadFixture(file)),
  );
}

export interface DocZipSpec {
  nsu: number | null;
  schema: string;
  xml?: string;
  /** Wins over `xml`; use it to embed corrupt content verbatim. */
  base64?: string;
}

export interface RetDistOpts {
  cStat: string;
  xMotivo?: string;
  tpAmb?: 1 | 2;
  dhResp?: string;
  ultNsu?: number | null;
  maxNsu?: number | null;
  docs?: DocZipSpec[];
}

const DEFAULT_X_MOTIVO: Record<string, string> = {
  '138': 'Documento(s) localizado(s)',
  '137': 'Nenhum documento localizado',
  '656':
    'Rejeicao: Consumo Indevido (Deve ser utilizado o ultNSU nas solicitacoes subsequentes. Tente apos 1 hora)',
  '108': 'Servico Paralisado Momentaneamente (curto prazo)',
  '109': 'Servico Paralisado sem Previsao',
  '589':
    'Rejeicao: Numero do NSU informado superior ao maior NSU da base de dados do Ambiente Nacional',
  '593': 'Rejeicao: CNPJ-Base consultado difere do CNPJ-Base do Certificado Digital',
};

/** Bare <retDistDFeInt> XML (no SOAP envelope), exactly as SEFAZ serialises it. */
export function buildRetDistDFeInt(opts: RetDistOpts): string {
  const xMotivo = opts.xMotivo ?? DEFAULT_X_MOTIVO[opts.cStat] ?? 'Rejeicao: teste';
  let xml =
    '<retDistDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">' +
    `<tpAmb>${opts.tpAmb ?? 1}</tpAmb><verAplic>1.7.6</verAplic><cStat>${opts.cStat}</cStat>` +
    `<xMotivo>${xMotivo}</xMotivo><dhResp>${opts.dhResp ?? '2026-11-27T09:00:00-03:00'}</dhResp>`;
  if (typeof opts.ultNsu === 'number') xml += `<ultNSU>${formatNsu(opts.ultNsu)}</ultNSU>`;
  if (typeof opts.maxNsu === 'number') xml += `<maxNSU>${formatNsu(opts.maxNsu)}</maxNSU>`;
  if (opts.docs && opts.docs.length > 0) {
    xml += '<loteDistDFeInt>';
    for (const doc of opts.docs) {
      const nsuAttr = doc.nsu === null ? '' : ` NSU="${formatNsu(doc.nsu)}"`;
      const content = doc.base64 ?? gzipBase64(doc.xml ?? '');
      xml += `<docZip${nsuAttr} schema="${doc.schema}">${content}</docZip>`;
    }
    xml += '</loteDistDFeInt>';
  }
  return xml + '</retDistDFeInt>';
}

/** What SEFAZ returns on the wire: a SOAP 1.2 envelope around the bare result element. */
export function soapResponse(innerXml: string, service: 'DIST' | 'EVENT'): string {
  const head =
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">' +
    '<soap:Body>';
  const tail = '</soap:Body></soap:Envelope>';
  const inner = innerXml.trim();
  if (service === 'DIST') {
    return (
      head +
      '<nfeDistDFeInteresseResponse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe">' +
      `<nfeDistDFeInteresseResult>${inner}</nfeDistDFeInteresseResult>` +
      '</nfeDistDFeInteresseResponse>' +
      tail
    );
  }
  return (
    head +
    '<nfeRecepcaoEventoNFResult xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4">' +
    `${inner}</nfeRecepcaoEventoNFResult>` +
    tail
  );
}

/** SOAP-wrapped buildRetDistDFeInt: use this in every transport script (gateway callers unwrap it). */
export function distSoapBody(opts: RetDistOpts): string {
  return soapResponse(buildRetDistDFeInt(opts), 'DIST');
}

/** The SOAP body SEFAZ would return for a stored inner-XML fixture such as ret-dist-656.xml. */
export function sefazResponseFixture(name: string, service: 'DIST' | 'EVENT' = 'DIST'): string {
  return soapResponse(loadFixture(name).trim(), service);
}
