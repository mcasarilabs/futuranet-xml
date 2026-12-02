import {
  type SefazHttpRequest,
  type SefazHttpResponse,
  type SefazTransport,
  SefazTransportError,
} from '../../src/modules/xml-manager/sefaz/transport.js';

type OnPost = (req: SefazHttpRequest) => void | Promise<void>;

export type ScriptedReply =
  | { body: string; status?: number; latencyMs?: number; onPost?: OnPost }
  | { transportError: string; onPost?: OnPost };

/** Scripted SEFAZ transport for tests: replies in order, records every request. */
export class FakeSefazTransport implements SefazTransport {
  readonly requests: SefazHttpRequest[] = [];
  private readonly queue: ScriptedReply[] = [];

  /** A plain string is shorthand for `{ body }` (status 200, latencyMs 0). */
  enqueue(...replies: Array<string | ScriptedReply>): this {
    for (const reply of replies) {
      this.queue.push(typeof reply === 'string' ? { body: reply } : reply);
    }
    return this;
  }

  enqueueError(message?: string): this {
    return this.enqueue({ transportError: message ?? 'transport error' });
  }

  remaining(): number {
    return this.queue.length;
  }

  async post(req: SefazHttpRequest): Promise<SefazHttpResponse> {
    this.requests.push(req);
    const reply = this.queue.shift();
    if (!reply) throw new Error('FakeSefazTransport: no scripted response left');
    await reply.onPost?.(req);
    if ('transportError' in reply) throw new SefazTransportError(reply.transportError);
    return { status: reply.status ?? 200, body: reply.body, latencyMs: reply.latencyMs ?? 0 };
  }
}
