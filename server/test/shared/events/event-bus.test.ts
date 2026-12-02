import { describe, expect, it, vi } from 'vitest';
import { EventBus, type DocumentIngestedEvent } from '../../../src/shared/events/event-bus.js';

const ingested: DocumentIngestedEvent = {
  type: 'xm.document.ingested',
  tenantId: 't1',
  companyId: 'c1',
  documentId: 'd1',
  docType: 'RES_NFE',
  chNFe: '35261112345678000195550010000000011000000014',
};

describe('EventBus', () => {
  it('delivers an event only to handlers of its type', async () => {
    const bus = new EventBus();
    const onDoc = vi.fn(async () => {});
    const onCompany = vi.fn(async () => {});
    bus.subscribe('xm.document.ingested', onDoc);
    bus.subscribe('company.changed', onCompany);
    await bus.publish(ingested);
    expect(onDoc).toHaveBeenCalledWith(ingested);
    expect(onCompany).not.toHaveBeenCalled();
  });

  it('runs handlers sequentially in subscription order', async () => {
    const bus = new EventBus();
    const order: string[] = [];
    bus.subscribe('xm.document.ingested', async () => {
      await new Promise((r) => setImmediate(r));
      order.push('first');
    });
    bus.subscribe('xm.document.ingested', async () => {
      order.push('second');
    });
    await bus.publish(ingested);
    expect(order).toEqual(['first', 'second']);
  });

  it('isolates a failing handler and reports it to onError', async () => {
    const onError = vi.fn();
    const bus = new EventBus(onError);
    const after = vi.fn(async () => {});
    bus.subscribe('xm.document.ingested', async () => {
      throw new Error('handler failed');
    });
    bus.subscribe('xm.document.ingested', after);
    await expect(bus.publish(ingested)).resolves.toBeUndefined();
    expect(after).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'handler failed' }),
      ingested,
    );
  });

  it('resolves when nobody subscribed', async () => {
    await expect(
      new EventBus().publish({ type: 'company.changed', tenantId: 't1', companyId: 'c1' }),
    ).resolves.toBeUndefined();
  });
});
