import { TEST_CNPJ } from './test-certificate.js';

export const EMITTER_CNPJ = '12345678000195';
export const SCHEMAS = {
  resNFe: 'resNFe_v1.01.xsd',
  procNFe: 'procNFe_v4.00.xsd',
  resEvento: 'resEvento_v1.01.xsd',
  procEvento: 'procEventoNFe_v1.00.xsd',
} as const;

/** 44-digit NF-e access key with a valid mod-11 check digit. */
export function accessKey(seq: number, cnpjEmit = EMITTER_CNPJ): string {
  const body =
    '35' + '2611' + cnpjEmit + '55' + '001' + String(seq).padStart(9, '0') + '1' + '00000001';
  let sum = 0;
  let weight = 2;
  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const rest = sum % 11;
  return body + String(rest < 2 ? 0 : 11 - rest);
}

interface NfeParams {
  chNFe: string;
  cSitNFe?: 1 | 2 | 3;
  vNF?: string;
  cnpjEmit?: string;
  xNome?: string;
  dhEmi?: string;
  cnpjDest?: string;
}

export function resNfeXml(p: NfeParams): string {
  return `<resNFe xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><chNFe>${p.chNFe}</chNFe><CNPJ>${p.cnpjEmit ?? EMITTER_CNPJ}</CNPJ><xNome>${p.xNome ?? 'Fornecedor Teste Ltda'}</xNome><IE>110042490114</IE><dhEmi>${p.dhEmi ?? '2026-11-20T10:00:00-03:00'}</dhEmi><tpNF>1</tpNF><vNF>${p.vNF ?? '1500.00'}</vNF><digVal>vFL68WETQ+mvj1aJAMDx+oVi928=</digVal><dhRecbto>2026-11-20T10:00:05-03:00</dhRecbto><nProt>135260000000001</nProt><cSitNFe>${p.cSitNFe ?? 1}</cSitNFe></resNFe>`;
}

export function procNfeXml(p: NfeParams): string {
  return `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${p.chNFe}" versao="4.00"><ide><cUF>35</cUF><natOp>Venda de mercadoria</natOp><mod>55</mod><serie>1</serie><nNF>482</nNF><dhEmi>${p.dhEmi ?? '2026-11-20T10:00:00-03:00'}</dhEmi><tpNF>1</tpNF></ide><emit><CNPJ>${p.cnpjEmit ?? EMITTER_CNPJ}</CNPJ><xNome>${p.xNome ?? 'Fornecedor Teste Ltda'}</xNome><IE>110042490114</IE></emit><dest><CNPJ>${p.cnpjDest ?? TEST_CNPJ}</CNPJ><xNome>Destinatario Teste</xNome></dest><total><ICMSTot><vNF>${p.vNF ?? '1500.00'}</vNF></ICMSTot></total></infNFe></NFe><protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><chNFe>${p.chNFe}</chNFe><dhRecbto>2026-11-20T10:00:05-03:00</dhRecbto><nProt>135260000000001</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe></nfeProc>`;
}

export function resEventoXml(p: {
  chNFe: string;
  tpEvento?: string;
  nSeqEvento?: number;
  xEvento?: string;
}): string {
  return `<resEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01"><cOrgao>35</cOrgao><CNPJ>${EMITTER_CNPJ}</CNPJ><chNFe>${p.chNFe}</chNFe><dhEvento>2026-11-21T09:00:00-03:00</dhEvento><tpEvento>${p.tpEvento ?? '110111'}</tpEvento><nSeqEvento>${p.nSeqEvento ?? 1}</nSeqEvento><xEvento>${p.xEvento ?? 'Cancelamento'}</xEvento><dhRecbto>2026-11-21T09:00:03-03:00</dhRecbto><nProt>135260000000002</nProt></resEvento>`;
}

export interface RetEventoParams {
  chNFe: string;
  cStat: string;
  xMotivo: string;
  nProt?: string;
}

/** Full SOAP 1.2 response of NFeRecepcaoEvento4. */
export function retEnvEventoSoap(p: {
  lotCStat?: string;
  lotXMotivo?: string;
  events: RetEventoParams[];
}): string {
  const events = p.events
    .map(
      (e) =>
        `<retEvento versao="1.00"><infEvento><tpAmb>2</tpAmb><verAplic>AN_1.0.0</verAplic><cOrgao>91</cOrgao><cStat>${e.cStat}</cStat><xMotivo>${e.xMotivo}</xMotivo><chNFe>${e.chNFe}</chNFe><tpEvento>210210</tpEvento><xEvento>Ciencia da Operacao</xEvento><nSeqEvento>1</nSeqEvento><dhRegEvento>2026-11-27T09:00:01-03:00</dhRegEvento>${e.nProt ? `<nProt>${e.nProt}</nProt>` : ''}</infEvento></retEvento>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><nfeResultMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4"><retEnvEvento xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.00"><idLote>1</idLote><tpAmb>2</tpAmb><verAplic>AN_1.0.0</verAplic><cOrgao>91</cOrgao><cStat>${p.lotCStat ?? '128'}</cStat><xMotivo>${p.lotXMotivo ?? 'Lote de evento processado'}</xMotivo>${events}</retEnvEvento></nfeResultMsg></soap:Body></soap:Envelope>`;
}
