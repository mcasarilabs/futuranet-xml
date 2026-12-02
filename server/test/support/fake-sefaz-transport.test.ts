// server/test/support/fake-sefaz-transport.test.ts
import { describe, expect, it } from 'vitest';
import { DIST_SOAP_ACTION } from '../../src/modules/xml-manager/sefaz/soap.js';
import {
  type SefazHttpRequest,
  SefazTransportError,
} from '../../src/modules/xml-manager/sefaz/transport.js';
import { FakeSefazTransport } from './fake-sefaz-transport.js';

const REQ: SefazHttpRequest = {
  url: 'https://sefaz.test/dist',
  soapAction: DIST_SOAP_ACTION,
  body: '<x/>',
  certificate: { pfx: Buffer.from('pfx'), passphrase: 'secret', fingerprint: 'ab' },
  timeoutMs: 60_000,
};

describe('FakeSefazTransport', () => {
  it('replies in order with defaults status 200 / latency 0 and records requests', async () => {
    const t = new FakeSefazTransport().enqueue(
      { body: '<a/>' },
      { body: '<b/>', status: 500, latencyMs: 12 },
    );
    expect(await t.post(REQ)).toEqual({ status: 200, body: '<a/>', latencyMs: 0 });
    expect(await t.post({ ...REQ, body: '<y/>' })).toEqual({
      status: 500,
      body: '<b/>',
      latencyMs: 12,
    });
    expect(t.requests.map((r) => r.body)).toEqual(['<x/>', '<y/>']);
    expect(t.remaining()).toBe(0);
  });

  it('throws SefazTransportError for a scripted transport error and still records the request', async () => {
    const t = new FakeSefazTransport().enqueue({ transportError: 'socket hang up' });
    await expect(t.post(REQ)).rejects.toBeInstanceOf(SefazTransportError);
    expect(t.requests).toHaveLength(1);
  });

  it('fails loudly (not as a transport error) when no reply is scripted', async () => {
    const t = new FakeSefazTransport();
    const err = await t.post(REQ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(SefazTransportError);
    expect((err as Error).message).toBe('FakeSefazTransport: no scripted response left');
  });

  it('runs onPost after recording and before replying', async () => {
    const seen: number[] = [];
    const t = new FakeSefazTransport();
    t.enqueue({ body: '<a/>', onPost: () => void seen.push(t.requests.length) });
    await t.post(REQ);
    expect(seen).toEqual([1]);
  });

  it('accepts plain strings as bodies and enqueueError as a transport error shorthand', async () => {
    const t = new FakeSefazTransport().enqueue('<a/>').enqueueError('ETIMEDOUT');
    expect(await t.post(REQ)).toEqual({ status: 200, body: '<a/>', latencyMs: 0 });
    await expect(t.post(REQ)).rejects.toThrow('ETIMEDOUT');
    expect(t.requests).toHaveLength(2);
  });

  it('SefazTransportError is a named Error', () => {
    const err = new SefazTransportError('timeout');
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('SefazTransportError');
  });
});
