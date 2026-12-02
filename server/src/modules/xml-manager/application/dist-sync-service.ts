import type { Logger } from 'pino';
import type { Clock } from '../../../shared/clock.js';
import type { AppConfig } from '../../../shared/config/env.js';
import type { Database } from '../../../shared/db/client.js';
import { UF_IBGE_CODES } from '../../../shared/ids/uf.js';
import { classifyDistCStat } from '../domain/cstat.js';
import type { SyncStatus } from '../domain/sync-state.js';
import { SyncStateRepo } from '../infra/sync-state-repo.js';
import { decodeDocZip } from '../sefaz/doczip.js';
import { buildDistDFeInt } from '../sefaz/dist-request.js';
import { parseRetDistDFeInt, type RetDistDFeInt } from '../sefaz/dist-response.js';
import { extractSoapResult, wrapDistSoap } from '../sefaz/soap.js';
import type { IngestInputDoc, IngestResult, IngestionService } from './ingestion-service.js';
import type { SefazGateway } from './sefaz-gateway.js';
import { applySyncEvent, toSyncConfig } from './sync-effects.js';

export const MAX_DIST_CYCLES = 20;

export class DistSyncService {
  constructor(
    private readonly deps: {
      db: Database;
      clock: Clock;
      config: AppConfig;
      gateway: SefazGateway;
      ingestion: IngestionService;
      logger: Logger;
    },
  ) {}

  /** Runs distNSU cycles for one CNPJ. The caller (job) owns claim and release of the lease. */
  async runForCompany(
    companyId: string,
    workerId: string,
  ): Promise<{ cycles: number; finalStatus: SyncStatus }> {
    const { db, clock, config, gateway, ingestion, logger } = this.deps;
    const syncRepo = new SyncStateRepo(db);
    const cfg = toSyncConfig(config);
    const ctx = await syncRepo.companyContext(companyId);
    if (!ctx) return { cycles: 0, finalStatus: 'DISABLED' };
    const scope = { tenantId: ctx.tenantId, companyId };

    const transportFailure = async (message: string): Promise<void> => {
      await db.transaction((tx) =>
        applySyncEvent(tx, scope, { kind: 'TRANSPORT_ERROR', message }, clock.now(), cfg),
      );
    };

    let cycles = 0;
    while (cycles < MAX_DIST_CYCLES) {
      const now = clock.now();
      if (!(await syncRepo.renewLease(companyId, workerId, now))) break;
      const state = await syncRepo.find(ctx.tenantId, companyId);
      if (!state) break;

      const body = wrapDistSoap(
        buildDistDFeInt({
          tpAmb: ctx.environment,
          cUFAutor: UF_IBGE_CODES[ctx.uf],
          cnpj: ctx.cnpj,
          query: { kind: 'DIST_NSU', ultNsu: state.localUltNsu },
        }),
      );
      const outcome = await gateway.dispatch({
        tenantId: ctx.tenantId,
        companyId,
        queryType: 'DIST_NSU',
        origin: 'SCHEDULER',
        workerId,
        requestNsu: state.localUltNsu,
        service: 'DIST',
        body,
      });
      if (!outcome.ok) break;
      cycles++;

      if ('transportError' in outcome) {
        await transportFailure(outcome.transportError);
        break;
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
        await transportFailure(message);
        logger.error({ companyId, error: message }, 'unparseable distDFe response');
        break;
      }

      const docs: IngestInputDoc[] = ret.docs.map((d) => {
        try {
          return { nsu: d.nsu, schema: d.schema, xml: decodeDocZip(d.base64) };
        } catch {
          logger.warn({ companyId, nsu: d.nsu }, 'docZip decode failed');
          return { nsu: d.nsu, schema: d.schema, xml: null, rawBase64: d.base64 };
        }
      });

      const cls = classifyDistCStat(ret.cStat);
      let ingestResult: IngestResult | undefined;
      const applied = await db.transaction(async (tx) => {
        if (cls === 'DOCS_FOUND') {
          ingestResult = await ingestion.ingest(tx, { ...ctx, source: 'DIST_NSU' }, docs);
        }
        return applySyncEvent(
          tx,
          scope,
          {
            kind: 'DIST_RESPONSE',
            cStat: ret.cStat,
            xMotivo: ret.xMotivo,
            ultNsu: ret.ultNsu,
            maxNsu: ret.maxNsu,
            docCount: docs.length,
          },
          now,
          cfg,
          cls === 'DOCS_FOUND' || cls === 'NO_DOCS' ? { lastSuccessAt: now } : undefined,
        );
      });

      if (ingestResult) await ingestion.publishAfterCommit(ingestResult);
      await gateway.recordResult(outcome.requestId, {
        cStat: ret.cStat,
        xMotivo: ret.xMotivo,
        ultNsu: ret.ultNsu,
        maxNsu: ret.maxNsu,
        docCount: docs.length,
      });
      if (cls === 'UNKNOWN') {
        logger.error(
          { companyId, cStat: ret.cStat, xMotivo: ret.xMotivo },
          'unknown distDFe cStat',
        );
      } else if (cls === 'REQUEST_INVALID') {
        logger.error(
          { companyId, cStat: ret.cStat, xMotivo: ret.xMotivo, body },
          'distDFe request rejected as invalid',
        );
      }
      if (!applied.continueDist) break;
    }

    const final = await syncRepo.find(ctx.tenantId, companyId);
    return { cycles, finalStatus: final?.status ?? 'DISABLED' };
  }
}
