import type { Logger } from 'pino';
import type { Clock } from '../../../shared/clock.js';
import type { AppConfig } from '../../../shared/config/env.js';
import type { Database } from '../../../shared/db/client.js';
import { UF_IBGE_CODES } from '../../../shared/ids/uf.js';
import { backoffDelayMs } from '../domain/backoff.js';
import { classifyDistCStat } from '../domain/cstat.js';
import { RecoveryQueueRepo } from '../infra/recovery-queue-repo.js';
import { SyncStateRepo } from '../infra/sync-state-repo.js';
import { buildDistDFeInt } from '../sefaz/dist-request.js';
import { parseRetDistDFeInt, type RetDistDFeInt } from '../sefaz/dist-response.js';
import { decodeDocZip } from '../sefaz/doczip.js';
import { extractSoapResult, wrapDistSoap } from '../sefaz/soap.js';
import type { IngestInputDoc, IngestResult, IngestionService } from './ingestion-service.js';
import type { SefazGateway } from './sefaz-gateway.js';
import { applySyncEvent, toSyncConfig } from './sync-effects.js';

export interface GapRecoveryDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
  gateway: SefazGateway;
  ingestion: IngestionService;
  logger: Logger;
}

export type GapRecoveryStop = 'QUOTA' | 'LOCK' | 'DONE' | 'ERROR';

export class GapRecoveryService {
  constructor(private readonly deps: GapRecoveryDeps) {}

  /**
   * Resolves PENDING recovery items with consNSU, ascending by NSU (origin RECOVERY, at most
   * 15/h through the gateway quota). When `workerId` is given the lease is renewed before every
   * call. `processed` counts consNSU calls dispatched.
   */
  async runForCompany(
    companyId: string,
    workerId?: string,
  ): Promise<{ processed: number; stoppedBy: GapRecoveryStop }> {
    const { db, clock, config, gateway, ingestion, logger } = this.deps;
    const syncRepo = new SyncStateRepo(db);
    const ctx = await syncRepo.companyContext(companyId);
    if (!ctx || !ctx.active) return { processed: 0, stoppedBy: 'DONE' };
    const cfg = toSyncConfig(config);
    let processed = 0;

    for (;;) {
      const now = clock.now();
      if (workerId && !(await syncRepo.renewLease(companyId, workerId, now))) {
        return { processed, stoppedBy: 'ERROR' };
      }

      const next = await db.transaction(async (tx) => {
        const state = await new SyncStateRepo(tx).getForUpdate(ctx.tenantId, companyId);
        if (state.status !== 'RECOVERING_GAPS') return 'DONE' as const;
        const queue = new RecoveryQueueRepo(tx);
        if ((await queue.countPending(ctx.tenantId, companyId, state.recoveryTargetNsu)) === 0) {
          await applySyncEvent(tx, ctx, { kind: 'RECOVERY_COMPLETE' }, now, cfg);
          return 'DONE' as const;
        }
        return queue.nextPending(ctx.tenantId, companyId, state.recoveryTargetNsu);
      });
      if (next === 'DONE' || next === null) return { processed, stoppedBy: 'DONE' };
      const item = next;
      // Strict ascending order: never skip ahead while the lowest item waits for its retry.
      if (item.nextAttemptAt.getTime() > now.getTime()) return { processed, stoppedBy: 'ERROR' };

      const body = wrapDistSoap(
        buildDistDFeInt({
          tpAmb: ctx.environment,
          cUFAutor: UF_IBGE_CODES[ctx.uf],
          cnpj: ctx.cnpj,
          query: { kind: 'CONS_NSU', nsu: item.nsu },
        }),
      );
      const outcome = await gateway.dispatch({
        tenantId: ctx.tenantId,
        companyId,
        queryType: 'CONS_NSU',
        origin: 'RECOVERY',
        requestNsu: item.nsu,
        service: 'DIST',
        body,
      });
      if (!outcome.ok) {
        // The gateway refused before any HTTP call: nothing to record, nothing consumed.
        const reason = outcome.rejection.reason;
        const stoppedBy: GapRecoveryStop =
          reason === 'QUOTA_EXCEEDED' ? 'QUOTA' : reason === 'COMPANY_LOCKED' ? 'LOCK' : 'ERROR';
        return { processed, stoppedBy };
      }
      processed++;

      /** Company BACKOFF + item retry after a transport-level failure (the gateway closed the row). */
      const backoffAfterFailure = async (message: string): Promise<GapRecoveryStop> => {
        await db.transaction(async (tx) => {
          const applied = await applySyncEvent(
            tx,
            ctx,
            { kind: 'TRANSPORT_ERROR', message },
            now,
            cfg,
          );
          await new RecoveryQueueRepo(tx).scheduleRetry(
            ctx.tenantId,
            item.id,
            {
              cStat: null,
              xMotivo: message,
              nextAttemptAt:
                applied.state.backoffUntil ??
                new Date(now.getTime() + backoffDelayMs(item.retryCount)),
            },
            now,
          );
        });
        return 'ERROR';
      };

      if ('transportError' in outcome) {
        return { processed, stoppedBy: await backoffAfterFailure(outcome.transportError) };
      }

      let ret: RetDistDFeInt;
      try {
        ret = parseRetDistDFeInt(extractSoapResult(outcome.response.body, 'retDistDFeInt'));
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
        logger.error({ companyId, nsu: item.nsu, error: message }, 'unparseable consNSU response');
        return { processed, stoppedBy: await backoffAfterFailure(message) };
      }

      const docs: IngestInputDoc[] = ret.docs.map((d) => {
        try {
          return { nsu: d.nsu ?? item.nsu, schema: d.schema, xml: decodeDocZip(d.base64) };
        } catch {
          logger.warn({ companyId, nsu: d.nsu }, 'docZip decode failed');
          return { nsu: d.nsu ?? item.nsu, schema: d.schema, xml: null, rawBase64: d.base64 };
        }
      });

      const res = { cStat: ret.cStat, xMotivo: ret.xMotivo };
      const cls = classifyDistCStat(ret.cStat);
      let ingestResult: IngestResult | undefined;
      await db.transaction(async (tx) => {
        const queue = new RecoveryQueueRepo(tx);
        const applied = await applySyncEvent(
          tx,
          ctx,
          { kind: 'POINT_RESPONSE', queryType: 'CONS_NSU', ...res },
          now,
          cfg,
        );
        if (cls === 'DOCS_FOUND' && docs.length > 0) {
          ingestResult = await ingestion.ingest(
            tx,
            { tenantId: ctx.tenantId, companyId, cnpj: ctx.cnpj, source: 'CONS_NSU' },
            docs,
          );
          await queue.markRecovered(
            ctx.tenantId,
            item.id,
            { documentId: ingestResult.documentIds[0] ?? null, ...res },
            now,
          );
        } else if (cls === 'DOCS_FOUND' || cls === 'NO_DOCS') {
          await queue.markNotFound(ctx.tenantId, item.id, res, now);
        } else if (cls === 'DOCUMENT_REJECTED' || cls === 'NSU_AHEAD') {
          // These do not change the company on point queries: close the item or it repeats forever.
          await queue.markFailed(ctx.tenantId, item.id, res, now);
        } else if (cls === 'SERVICE_UNAVAILABLE' || cls === 'UNKNOWN') {
          await queue.scheduleRetry(
            ctx.tenantId,
            item.id,
            {
              ...res,
              nextAttemptAt:
                applied.state.backoffUntil ??
                new Date(now.getTime() + backoffDelayMs(item.retryCount)),
            },
            now,
          );
        }
        // IMPROPER_CONSUMPTION (locked), AUTH_ERROR and REQUEST_INVALID (paused): item untouched.
      });

      if (ingestResult) await ingestion.publishAfterCommit(ingestResult);
      await gateway.recordResult(outcome.requestId, {
        ...res,
        ultNsu: ret.ultNsu,
        maxNsu: ret.maxNsu,
        docCount: ret.docs.length,
      });
      if (cls === 'UNKNOWN') {
        logger.error({ companyId, cStat: ret.cStat }, 'unknown cStat on consNSU');
      }
      if (cls === 'IMPROPER_CONSUMPTION') return { processed, stoppedBy: 'LOCK' };
      if (
        cls === 'SERVICE_UNAVAILABLE' ||
        cls === 'UNKNOWN' ||
        cls === 'AUTH_ERROR' ||
        cls === 'REQUEST_INVALID'
      ) {
        return { processed, stoppedBy: 'ERROR' };
      }
    }
  }
}
