// server/test/modules/xml-manager/sefaz/https-transport.test.ts
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import type { TLSSocket } from 'node:tls';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HttpsSefazTransport } from '../../../../src/modules/xml-manager/sefaz/https-transport.js';
import { DIST_SOAP_ACTION } from '../../../../src/modules/xml-manager/sefaz/soap.js';
import {
  type SefazHttpRequest,
  SefazTransportError,
} from '../../../../src/modules/xml-manager/sefaz/transport.js';
import {
  TEST_PFX,
  TEST_PFX_PASSWORD,
  createServerTlsMaterial,
} from '../../../support/test-certificate.js';

const tls = createServerTlsMaterial();
const seen: Array<{
  method?: string;
  contentType?: string | string[];
  body: string;
  peerCn?: string | string[];
}> = [];
let server: Server;
let baseUrl: string;
const transport = new HttpsSefazTransport(Buffer.from(tls.certPem));

beforeAll(async () => {
  server = createServer(
    { key: tls.keyPem, cert: tls.certPem, requestCert: true, rejectUnauthorized: false },
    (req, res) => {
      let body = '';
      req.on('data', (c: Buffer) => (body += c.toString('utf8')));
      req.on('end', () => {
        const peer = (req.socket as TLSSocket).getPeerCertificate();
        seen.push({
          method: req.method,
          contentType: req.headers['content-type'],
          body,
          peerCn: peer.subject?.CN,
        });
        if (req.url === '/hang') return; // never answers
        res.statusCode = req.url === '/fault' ? 500 : 200;
        res.end(req.url === '/fault' ? '<soap:Fault/>' : '<ok/>');
      });
    },
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  transport.destroy();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const request = (path: string, overrides: Partial<SefazHttpRequest> = {}): SefazHttpRequest => ({
  url: `${baseUrl}${path}`,
  soapAction: DIST_SOAP_ACTION,
  body: '<soap12:Envelope/>',
  certificate: { pfx: TEST_PFX, passphrase: TEST_PFX_PASSWORD, fingerprint: 'test-a1' },
  timeoutMs: 5_000,
  ...overrides,
});

describe('HttpsSefazTransport', () => {
  it('POSTs the SOAP body with the SOAP 1.2 content type and presents the client PFX', async () => {
    const res = await transport.post(request('/ok'));
    expect(res.status).toBe(200);
    expect(res.body).toBe('<ok/>');
    expect(res.latencyMs).toBeGreaterThanOrEqual(0);
    expect(seen.at(-1)).toEqual({
      method: 'POST',
      contentType:
        'application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse"',
      body: '<soap12:Envelope/>',
      peerCn: 'EMPRESA TESTE LTDA:12345678000195',
    });
  });

  it('resolves non-2xx responses (SOAP faults arrive as HTTP 500)', async () => {
    const res = await transport.post(request('/fault'));
    expect(res.status).toBe(500);
    expect(res.body).toBe('<soap:Fault/>');
  });

  it('throws SefazTransportError on timeout', async () => {
    await expect(transport.post(request('/hang', { timeoutMs: 300 }))).rejects.toThrow(
      SefazTransportError,
    );
  });

  it('throws SefazTransportError when the server is not trusted by the CA bundle', async () => {
    const other = new HttpsSefazTransport(Buffer.from(createServerTlsMaterial().certPem));
    await expect(other.post(request('/ok'))).rejects.toThrow(SefazTransportError);
    other.destroy();
  });

  it('throws SefazTransportError for a wrong PFX passphrase without leaking it', async () => {
    const err = await transport
      .post(
        request('/ok', {
          certificate: { pfx: TEST_PFX, passphrase: 'wrong-pass', fingerprint: 'bad' },
        }),
      )
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SefazTransportError);
    expect((err as Error).message).not.toContain('wrong-pass');
  });

  it('throws SefazTransportError when the connection is refused', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    await expect(
      transport.post(request('/ok', { url: `https://127.0.0.1:${port}/` })),
    ).rejects.toThrow(SefazTransportError);
  });
});
