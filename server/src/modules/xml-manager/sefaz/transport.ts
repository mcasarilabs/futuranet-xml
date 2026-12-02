/** Client certificate (A1) used for mTLS and, later, for signing. Never log these fields. */
export interface SefazCertificate {
  pfx: Buffer;
  passphrase: string;
  fingerprint: string;
}

export interface SefazHttpRequest {
  url: string;
  soapAction: string;
  /** Full SOAP envelope. */
  body: string;
  certificate: SefazCertificate;
  timeoutMs: number;
}

export interface SefazHttpResponse {
  status: number;
  body: string;
  latencyMs: number;
}

/** Network/TLS/timeout failure: SEFAZ may or may not have processed the request. */
export class SefazTransportError extends Error {
  override name = 'SefazTransportError';
}

/**
 * The raw HTTPS call. Only SefazGateway may use it (CLAUDE.md §4.1). Any HTTP status resolves
 * (SOAP faults arrive as HTTP 500); only network, TLS and timeout failures throw.
 */
export interface SefazTransport {
  post(req: SefazHttpRequest): Promise<SefazHttpResponse>;
}
