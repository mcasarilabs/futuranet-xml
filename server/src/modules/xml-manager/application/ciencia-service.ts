import type { Logger } from 'pino';
import type { Clock } from '../../../shared/clock.js';
import type { AppConfig } from '../../../shared/config/env.js';
import type { Database } from '../../../shared/db/client.js';
import { AppError } from '../../../shared/http/errors.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import { backoffDelayMs } from '../domain/backoff.js';
import { classifyEventCStat } from '../domain/cstat.js';
import { DocumentRepo } from '../infra/document-repo.js';
import { ManifestationRepo, type ManifestationRow } from '../infra/manifestation-repo.js';
import { SyncStateRepo } from '../infra/sync-state-repo.js';
import {
  MAX_EVENTS_PER_LOT,
  buildCienciaEvento,
  buildEnvEvento,
  formatDhEvento,
} from '../sefaz/event-request.js';
import { parseRetEnvEvento, type RetEnvEvento } from '../sefaz/event-response.js';
import { signEvento } from '../sefaz/signer.js';
import { extractSoapResult, wrapEventSoap } from '../sefaz/soap.js';
import type { CertificateVault, SefazGateway } from './sefaz-gateway.js';
import { applySyncEvent, toSyncConfig } from './sync-effects.js';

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

  /** Queues a manual ciência for a stored resNFe; the ciencia job sends it on its next tick. */
  async requestManual(
    tenantId: string,
    documentId: string,
  ): Promise<'ENQUEUED' | 'ALREADY_REQUESTED' | 'NOT_APPLICABLE'> {
    const doc = await new DocumentRepo(this.deps.db).getById(tenantId, documentId);
    if (!doc) throw new AppError('NOT_FOUND', msg('documents.notFound'), 404);
    if (doc.docType !== 'RES_NFE' || doc.cSitNfe !== 1 || !doc.chNfe) return 'NOT_APPLICABLE';
    const created = await new ManifestationRepo(this.deps.db).enqueue(tenantId, {
      companyId: doc.companyId,
      chNfe: doc.chNfe,
      documentId: doc.id,
      now: this.deps.clock.now(),
    });
    return created ? 'ENQUEUED' : 'ALREADY_REQUESTED';
  }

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

    const retry = async (
      row: ManifestationRow,
      info: { cStat?: string; xMotivo?: string } = {},
    ): Promise<void> => {
      const attempts = row.attempts + 1;
      const known = {
        ...(info.cStat !== undefined ? { cStat: info.cStat } : {}),
        ...(info.xMotivo !== undefined ? { xMotivo: info.xMotivo } : {}),
      };
      if (attempts >= MAX_CIENCIA_ATTEMPTS) {
        await repo.update(ctx.tenantId, row.id, { ...known, status: 'FAILED', attempts }, now);
      } else {
        await repo.update(
          ctx.tenantId,
          row.id,
          {
            ...known,
            attempts,
            nextAttemptAt: new Date(now.getTime() + backoffDelayMs(row.attempts)),
          },
          now,
        );
      }
    };
    const rescheduleAll = async (until: Date): Promise<void> => {
      for (const m of lot) await repo.update(ctx.tenantId, m.id, { nextAttemptAt: until }, now);
    };
    const reject = async (row: ManifestationRow, cStat: string, xMotivo: string) =>
      repo.update(ctx.tenantId, row.id, { status: 'REJECTED', cStat, xMotivo }, now);
    const applyCompanyEvent = async (
      resultClass: 'IMPROPER_CONSUMPTION' | 'AUTH_ERROR',
      cStat: string,
      xMotivo: string,
    ) =>
      db.transaction((tx) =>
        applySyncEvent(
          tx,
          { tenantId: ctx.tenantId, companyId },
          { kind: 'EVENT_RESPONSE', resultClass, cStat, xMotivo },
          now,
          toSyncConfig(this.deps.config),
        ),
      );

    if (!outcome.ok) {
      const rejection = outcome.rejection;
      await rescheduleAll('until' in rejection ? rejection.until : now);
      return { sent: 0 };
    }
    if ('transportError' in outcome) {
      for (const m of lot) await retry(m);
      return { sent: 0 };
    }

    let ret: RetEnvEvento;
    try {
      ret = parseRetEnvEvento(extractSoapResult(outcome.response.body, 'retEnvEvento'));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await gateway.recordResult(outcome.requestId, {
        cStat: null,
        xMotivo: null,
        ultNsu: null,
        maxNsu: null,
        docCount: null,
        error: message,
      });
      this.deps.logger.error({ companyId, error: message }, 'unparseable event response');
      for (const m of lot) await retry(m);
      return { sent: 0 };
    }

    if (ret.cStat !== '128') {
      const cls = classifyEventCStat(ret.cStat);
      if (cls === 'IMPROPER_CONSUMPTION') {
        const applied = await applyCompanyEvent(cls, ret.cStat, ret.xMotivo);
        await rescheduleAll(applied.state.lockedUntil ?? now);
      } else if (cls === 'AUTH_ERROR') {
        await applyCompanyEvent(cls, ret.cStat, ret.xMotivo);
      } else if (cls === 'SERVICE_UNAVAILABLE') {
        for (const m of lot) await retry(m, { cStat: ret.cStat, xMotivo: ret.xMotivo });
      } else {
        this.deps.logger.error(
          { companyId, cStat: ret.cStat, xMotivo: ret.xMotivo },
          'event lot rejected',
        );
        for (const m of lot) await reject(m, ret.cStat, ret.xMotivo);
      }
    } else {
      let companyEventApplied = false;
      for (const m of lot) {
        const event = ret.events.find((e) => e.chNFe === m.chNfe);
        if (!event) {
          await retry(m);
          continue;
        }
        const cls = classifyEventCStat(event.cStat);
        if (cls === 'REGISTERED') {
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
        } else if (cls === 'DUPLICATE') {
          await repo.update(
            ctx.tenantId,
            m.id,
            { status: 'DUPLICATE', cStat: event.cStat, xMotivo: event.xMotivo },
            now,
          );
        } else if (cls === 'SERVICE_UNAVAILABLE') {
          await retry(m, { cStat: event.cStat, xMotivo: event.xMotivo });
        } else if (cls === 'IMPROPER_CONSUMPTION' || cls === 'AUTH_ERROR') {
          let until = new Date(m.nextAttemptAt);
          if (!companyEventApplied) {
            companyEventApplied = true;
            const applied = await applyCompanyEvent(cls, event.cStat, event.xMotivo);
            if (cls === 'IMPROPER_CONSUMPTION') until = applied.state.lockedUntil ?? until;
          } else if (cls === 'IMPROPER_CONSUMPTION') {
            until =
              (await new SyncStateRepo(db).find(ctx.tenantId, companyId))?.lockedUntil ?? until;
          }
          if (cls === 'IMPROPER_CONSUMPTION') {
            await repo.update(ctx.tenantId, m.id, { nextAttemptAt: until }, now);
          }
        } else {
          await reject(m, event.cStat, event.xMotivo);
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
