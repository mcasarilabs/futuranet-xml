import type { ClientRequest } from 'node:http';
import { Agent, request } from 'node:https';
import {
  type SefazCertificate,
  type SefazHttpRequest,
  type SefazHttpResponse,
  type SefazTransport,
  SefazTransportError,
} from './transport.js';

/**
 * Real mTLS transport. One keep-alive Agent per certificate fingerprint. Never logs, never
 * interpolates the certificate or its passphrase, never disables server verification.
 */
export class HttpsSefazTransport implements SefazTransport {
  private readonly agents = new Map<string, Agent>();

  constructor(private readonly caBundle: Buffer) {}

  private agentFor(certificate: SefazCertificate): Agent {
    let agent = this.agents.get(certificate.fingerprint);
    if (!agent) {
      agent = new Agent({
        pfx: certificate.pfx,
        passphrase: certificate.passphrase,
        ca: this.caBundle,
        minVersion: 'TLSv1.2',
        keepAlive: true,
      });
      this.agents.set(certificate.fingerprint, agent);
    }
    return agent;
  }

  post(req: SefazHttpRequest): Promise<SefazHttpResponse> {
    return new Promise<SefazHttpResponse>((resolve, reject) => {
      const startedAt = performance.now();
      const wrap = (err: unknown): SefazTransportError =>
        err instanceof SefazTransportError
          ? err
          : new SefazTransportError(
              `SEFAZ transport failed: ${err instanceof Error ? err.message : String(err)}`,
              { cause: err },
            );

      let clientRequest: ClientRequest;
      try {
        // A wrong passphrase can throw synchronously while the TLS context is created.
        clientRequest = request(
          req.url,
          {
            method: 'POST',
            agent: this.agentFor(req.certificate),
            headers: {
              'Content-Type': `application/soap+xml; charset=utf-8; action="${req.soapAction}"`,
              'Content-Length': Buffer.byteLength(req.body),
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (chunk: Buffer) => chunks.push(chunk));
            res.on('end', () => {
              clearTimeout(timer);
              resolve({
                status: res.statusCode ?? 0,
                body: Buffer.concat(chunks).toString('utf8'),
                latencyMs: Math.round(performance.now() - startedAt),
              });
            });
            res.on('error', (err) => {
              clearTimeout(timer);
              reject(wrap(err));
            });
          },
        );
      } catch (err) {
        reject(wrap(err));
        return;
      }

      const timer = setTimeout(() => {
        clientRequest.destroy(
          new SefazTransportError(`SEFAZ request timed out after ${req.timeoutMs} ms`),
        );
      }, req.timeoutMs);
      clientRequest.on('error', (err) => {
        clearTimeout(timer);
        reject(wrap(err));
      });
      clientRequest.end(req.body);
    });
  }

  /** Closes every cached keep-alive agent (tests, worker shutdown). */
  destroy(): void {
    for (const agent of this.agents.values()) agent.destroy();
    this.agents.clear();
  }
}
