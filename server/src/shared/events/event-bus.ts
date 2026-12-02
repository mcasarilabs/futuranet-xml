export interface DocumentIngestedEvent {
  type: 'xm.document.ingested';
  tenantId: string;
  companyId: string;
  documentId: string;
  /** Same members as the xml-manager DocType (shared/ cannot import modules/). */
  docType: 'RES_NFE' | 'PROC_NFE' | 'RES_EVENTO' | 'PROC_EVENTO' | 'UNKNOWN';
  chNFe: string | null;
}

/** Published by shared/companies after a company is created, updated or deactivated. */
export interface CompanyChangedEvent {
  type: 'company.changed';
  tenantId: string;
  companyId: string;
}

export type DomainEvent = DocumentIngestedEvent | CompanyChangedEvent;

type Handler = (event: DomainEvent) => Promise<void>;

/**
 * In-process publish/subscribe. Handlers run sequentially in subscription order; a failing
 * handler is reported to `onError` and never stops the others or the publisher (publishers
 * emit after their DB commit).
 */
export class EventBus {
  private readonly handlers = new Map<DomainEvent['type'], Handler[]>();

  constructor(private readonly onError: (error: unknown, event: DomainEvent) => void = () => {}) {}

  subscribe<T extends DomainEvent['type']>(
    type: T,
    handler: (event: Extract<DomainEvent, { type: T }>) => Promise<void>,
  ): void {
    const list = this.handlers.get(type) ?? [];
    list.push(handler as Handler);
    this.handlers.set(type, list);
  }

  async publish(event: DomainEvent): Promise<void> {
    for (const handler of this.handlers.get(event.type) ?? []) {
      try {
        await handler(event);
      } catch (error) {
        this.onError(error, event);
      }
    }
  }
}
