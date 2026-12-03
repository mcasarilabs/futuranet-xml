import type { Logger } from 'pino';
import type { Clock } from '../../../shared/clock.js';
import type { AppConfig } from '../../../shared/config/env.js';
import type { Database } from '../../../shared/db/client.js';
import { ManifestationRepo } from '../infra/manifestation-repo.js';
import { SyncStateRepo } from '../infra/sync-state-repo.js';
import {
  MAX_EVENTS_PER_LOT,
  buildCienciaEvento,
  buildEnvEvento,
  formatDhEvento,
} from '../sefaz/event-request.js';
import { parseRetEnvEvento } from '../sefaz/event-response.js';
import { signEvento } from '../sefaz/signer.js';
import { extractSoapResult, wrapEventSoap } from '../sefaz/soap.js';
import type { CertificateVault, SefazGateway } from './sefaz-gateway.js';

export { MAX_EVENTS_PER_LOT };
export const MAX_CIENCIA_ATTEMPTS = 10;

export class CienciaService {
  constructor(
    private readonly deps: {
      db: Database;
      clock: Clock;
      config: AppConfig;
      gateway: SefazGateway;
      certificates: CertificateVault;
      logger: Logger;
    },
  ) {}

  /** Sends one signed lot (≤ 20 events) of pending ciência for a company. */
  async sendPendingForCompany(companyId: string): Promise<{ sent: number }> {
    const { db, clock, gateway, certificates } = this.deps;
    const ctx = await new SyncStateRepo(db).companyContext(companyId);
    if (!ctx) return { sent: 0 };
    const now = clock.now();
    const repo = new ManifestationRepo(db);
    const lot = await repo.claimDue(ctx.tenantId, companyId, now, MAX_EVENTS_PER_LOT);
    if (lot.length === 0) return { sent: 0 };

    const creds = await certificates.forCompany(ctx.tenantId, companyId);
    const dhEvento = formatDhEvento(now);
    const signed = lot.map((m) =>
      signEvento(
        buildCienciaEvento({
          tpAmb: ctx.environment,
          cnpj: ctx.cnpj,
          chNFe: m.chNfe,
          dhEvento,
        }),
        creds,
      ),
    );
    const idLote = String(now.getTime()).padStart(15, '0');
    const body = wrapEventSoap(buildEnvEvento(idLote, signed));

    const outcome = await gateway.dispatch({
      tenantId: ctx.tenantId,
      companyId,
      queryType: 'EVENT_CIENCIA',
      origin: 'CIENCIA',
      service: 'EVENT',
      body,
    });

    if (!outcome.ok) {
      const rejection = outcome.rejection;
      const until = 'until' in rejection ? rejection.until : now;
      for (const m of lot) await repo.update(ctx.tenantId, m.id, { nextAttemptAt: until }, now);
      return { sent: 0 };
    }
    if ('transportError' in outcome) return { sent: 0 };

    const ret = parseRetEnvEvento(extractSoapResult(outcome.response.body, 'retEnvEvento'));
    if (ret.cStat === '128') {
      for (const m of lot) {
        const event = ret.events.find((e) => e.chNFe === m.chNfe);
        if (event && event.cStat === '135') {
          await repo.update(
            ctx.tenantId,
            m.id,
            {
              status: 'REGISTERED',
              cStat: event.cStat,
              xMotivo: event.xMotivo,
              protocol: event.nProt,
            },
            now,
          );
        }
      }
    }
    await gateway.recordResult(outcome.requestId, {
      cStat: ret.cStat,
      xMotivo: ret.xMotivo,
      ultNsu: null,
      maxNsu: null,
      docCount: lot.length,
    });
    return { sent: lot.length };
  }
}
