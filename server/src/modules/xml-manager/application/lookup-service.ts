import type { Logger } from 'pino';
import type { Clock } from '../../../shared/clock.js';
import type { AppConfig } from '../../../shared/config/env.js';
import type { Database } from '../../../shared/db/client.js';
import { getCompanyForTenant } from '../../../shared/companies/company-service.js';
import { AppError } from '../../../shared/http/errors.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import { isValidAccessKey, normalizeAccessKey } from '../../../shared/ids/access-key.js';
import { UF_IBGE_CODES } from '../../../shared/ids/uf.js';
import { classifyDistCStat } from '../domain/cstat.js';
import { DocumentRepo } from '../infra/document-repo.js';
import { buildDistDFeInt } from '../sefaz/dist-request.js';
import { parseRetDistDFeInt, type RetDistDFeInt } from '../sefaz/dist-response.js';
import { decodeDocZip } from '../sefaz/doczip.js';
import { extractSoapResult, wrapDistSoap } from '../sefaz/soap.js';
import type { IngestInputDoc, IngestResult, IngestionService } from './ingestion-service.js';
import { rejectionToAppError, type SefazGateway } from './sefaz-gateway.js';
import { applySyncEvent, toSyncConfig } from './sync-effects.js';

export type LookupResult =
  { kind: 'FOUND'; documentId: string } | { kind: 'NOT_FOUND'; cStat: string; xMotivo: string };

export interface LookupDeps {
  db: Database;
  clock: Clock;
  config: AppConfig;
  gateway: SefazGateway;
  ingestion: IngestionService;
  logger: Logger;
}

/** Manual consChNFe lookups (origin MANUAL). Every SEFAZ call goes through the gateway. */
export class LookupService {
  constructor(private readonly deps: LookupDeps) {}

  async lookupByAccessKey(
    tenantId: string,
    companyId: string,
    accessKey: string,
  ): Promise<LookupResult> {
    const { db, clock, config, gateway, ingestion, logger } = this.deps;
    const chNFe = normalizeAccessKey(accessKey);
    if (!isValidAccessKey(chNFe)) {
      throw new AppError('VALIDATION_FAILED', msg('lookup.invalidKey'), 400);
    }
    const company = await getCompanyForTenant(db, tenantId, companyId);
    const docs = new DocumentRepo(db);
    const existing = await docs.findByChNfe(tenantId, companyId, chNFe, 'PROC_NFE');
    if (existing[0]) return { kind: 'FOUND', documentId: existing[0].id };

    const ctx = { tenantId, companyId };
    const cfg = toSyncConfig(config);
    const body = wrapDistSoap(
      buildDistDFeInt({
        tpAmb: company.environment,
        cUFAutor: UF_IBGE_CODES[company.uf as keyof typeof UF_IBGE_CODES],
        cnpj: company.cnpj,
        query: { kind: 'CONS_CH_NFE', chNFe },
      }),
    );
    const outcome = await gateway.dispatch({
      tenantId,
      companyId,
      queryType: 'CONS_CH_NFE',
      origin: 'MANUAL',
      chNFe,
      body,
      service: 'DIST',
    });
    if (!outcome.ok) throw rejectionToAppError(outcome.rejection);

    const transportFailure = async (message: string): Promise<LookupResult> => {
      await db.transaction((tx) =>
        applySyncEvent(tx, ctx, { kind: 'TRANSPORT_ERROR', message }, clock.now(), cfg),
      );
      return {
        kind: 'NOT_FOUND',
        cStat: 'TRANSPORT_ERROR',
        xMotivo: msg('lookup.transportError'),
      };
    };

    if ('transportError' in outcome) return transportFailure(outcome.transportError);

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
      logger.error({ companyId, error: message }, 'unparseable consChNFe response');
      return transportFailure(message);
    }

    const inputDocs: IngestInputDoc[] = ret.docs.map((d) => {
      try {
        return { nsu: d.nsu ?? null, schema: d.schema, xml: decodeDocZip(d.base64) };
      } catch {
        logger.warn({ companyId }, 'docZip decode failed');
        return { nsu: d.nsu ?? null, schema: d.schema, xml: null, rawBase64: d.base64 };
      }
    });
    const cls = classifyDistCStat(ret.cStat);
    const res = { cStat: ret.cStat, xMotivo: ret.xMotivo };
    let ingestResult: IngestResult | undefined;
    const applied = await db.transaction(async (tx) => {
      const result = await applySyncEvent(
        tx,
        ctx,
        { kind: 'POINT_RESPONSE', queryType: 'CONS_CH_NFE', ...res },
        clock.now(),
        cfg,
      );
      if (cls === 'DOCS_FOUND' && inputDocs.length > 0) {
        ingestResult = await ingestion.ingest(
          tx,
          { tenantId, companyId, cnpj: company.cnpj, source: 'CONS_CH_NFE' },
          inputDocs,
        );
      }
      return result;
    });
    if (ingestResult) await ingestion.publishAfterCommit(ingestResult);
    await gateway.recordResult(outcome.requestId, {
      ...res,
      ultNsu: ret.ultNsu,
      maxNsu: ret.maxNsu,
      docCount: ret.docs.length,
    });
    if (cls === 'UNKNOWN')
      logger.error({ companyId, cStat: ret.cStat }, 'unknown cStat on consChNFe');

    if (cls === 'IMPROPER_CONSUMPTION') {
      throw rejectionToAppError({
        reason: 'COMPANY_LOCKED',
        until: applied.state.lockedUntil ?? new Date(clock.now().getTime() + 65 * 60_000),
      });
    }
    if (cls === 'AUTH_ERROR') {
      throw rejectionToAppError({ reason: 'COMPANY_PAUSED', status: applied.state.status });
    }
    if (cls === 'DOCS_FOUND' && inputDocs.length > 0) {
      const insertedId = ingestResult?.documentIds[0];
      if (insertedId) return { kind: 'FOUND', documentId: insertedId };
      const rows = await docs.findByChNfe(tenantId, companyId, chNFe);
      const best = rows.find((r) => r.docType === 'PROC_NFE') ?? rows[0];
      if (best) return { kind: 'FOUND', documentId: best.id };
    }
    return { kind: 'NOT_FOUND', ...res };
  }
}
