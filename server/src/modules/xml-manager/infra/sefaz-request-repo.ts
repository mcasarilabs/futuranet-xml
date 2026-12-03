import { and, asc, desc, eq, gt, gte, inArray, lt, sql } from 'drizzle-orm';
import { companies } from '../../../shared/companies/tables.js';
import type { Database } from '../../../shared/db/client.js';
import type { QueryType, RequestOrigin } from '../domain/document-types.js';
import { xmSefazRequests } from './tables.js';

export interface SefazRequestView {
  id: string;
  companyId: string;
  cnpj: string;
  service: string;
  queryType: QueryType;
  origin: RequestOrigin;
  requestNsu: number | null;
  chNfe: string | null;
  status: string;
  cStat: string | null;
  xMotivo: string | null;
  ultNsu: number | null;
  maxNsu: number | null;
  docCount: number | null;
  latencyMs: number | null;
  startedAt: string;
  finishedAt: string | null;
  errorMessage: string | null;
}

export type SefazRequestRow = typeof xmSefazRequests.$inferSelect;

/** The outbound request log: audit trail AND quota ledger (design §5.4). `db` may be a tx. */
export class SefazRequestRepo {
  constructor(private readonly db: Database) {}

  async insertInFlight(
    tenantId: string,
    r: {
      companyId: string;
      service: 'DIST_DFE' | 'RECEPCAO_EVENTO';
      queryType: QueryType;
      origin: RequestOrigin;
      requestNsu: number | null;
      chNfe: string | null;
      startedAt: Date;
    },
  ): Promise<string> {
    const [row] = await this.db
      .insert(xmSefazRequests)
      .values({ tenantId, ...r, status: 'IN_FLIGHT' })
      .returning({ id: xmSefazRequests.id });
    return row!.id;
  }

  /**
   * Internal by id: the id always comes from insertInFlight, never from user input.
   * Fields that are not passed stay unchanged.
   */
  async finish(
    requestId: string,
    p: {
      status: 'COMPLETED' | 'TRANSPORT_ERROR';
      finishedAt: Date;
      cStat?: string | null;
      xMotivo?: string | null;
      ultNsu?: number | null;
      maxNsu?: number | null;
      docCount?: number | null;
      latencyMs?: number | null;
      errorMessage?: string | null;
    },
  ): Promise<void> {
    await this.db
      .update(xmSefazRequests)
      .set({
        status: p.status,
        finishedAt: p.finishedAt,
        updatedAt: p.finishedAt,
        ...(p.cStat !== undefined ? { cStat: p.cStat } : {}),
        ...(p.xMotivo !== undefined ? { xMotivo: p.xMotivo } : {}),
        ...(p.ultNsu !== undefined ? { ultNsu: p.ultNsu } : {}),
        ...(p.maxNsu !== undefined ? { maxNsu: p.maxNsu } : {}),
        ...(p.docCount !== undefined ? { docCount: p.docCount } : {}),
        ...(p.latencyMs !== undefined ? { latencyMs: p.latencyMs } : {}),
        ...(p.errorMessage !== undefined ? { errorMessage: p.errorMessage } : {}),
      })
      .where(eq(xmSefazRequests.id, requestId));
  }

  async setLatency(requestId: string, latencyMs: number): Promise<void> {
    await this.db
      .update(xmSefazRequests)
      .set({ latencyMs })
      .where(eq(xmSefazRequests.id, requestId));
  }

  /**
   * Start times of consNSU + consChNFe requests after `since` (strict), any status: a transport
   * error or an IN_FLIGHT row may still have reached SEFAZ, so it counts (Rule 4). Ascending.
   */
  async listPointQueryStarts(tenantId: string, companyId: string, since: Date): Promise<Date[]> {
    const rows = await this.db
      .select({ startedAt: xmSefazRequests.startedAt })
      .from(xmSefazRequests)
      .where(
        and(
          eq(xmSefazRequests.tenantId, tenantId),
          eq(xmSefazRequests.companyId, companyId),
          inArray(xmSefazRequests.queryType, ['CONS_NSU', 'CONS_CH_NFE']),
          gt(xmSefazRequests.startedAt, since),
        ),
      )
      .orderBy(asc(xmSefazRequests.startedAt));
    return rows.map((row) => row.startedAt);
  }

  async getById(tenantId: string, requestId: string): Promise<SefazRequestRow | null> {
    const [row] = await this.db
      .select()
      .from(xmSefazRequests)
      .where(and(eq(xmSefazRequests.id, requestId), eq(xmSefazRequests.tenantId, tenantId)));
    return row ?? null;
  }

  async listPaged(
    tenantId: string,
    f: { companyId?: string; queryType?: QueryType; cStat?: string; from?: Date; to?: Date },
    page: number,
    pageSize: number,
  ): Promise<{ items: SefazRequestView[]; total: number }> {
    const where = and(
      eq(xmSefazRequests.tenantId, tenantId),
      eq(companies.tenantId, tenantId),
      f.companyId ? eq(xmSefazRequests.companyId, f.companyId) : undefined,
      f.queryType ? eq(xmSefazRequests.queryType, f.queryType) : undefined,
      f.cStat ? eq(xmSefazRequests.cStat, f.cStat) : undefined,
      f.from ? gte(xmSefazRequests.startedAt, f.from) : undefined,
      f.to ? lt(xmSefazRequests.startedAt, f.to) : undefined,
    );
    const rows = await this.db
      .select({ r: xmSefazRequests, cnpj: companies.cnpj })
      .from(xmSefazRequests)
      .innerJoin(companies, eq(companies.id, xmSefazRequests.companyId))
      .where(where)
      .orderBy(desc(xmSefazRequests.startedAt), desc(xmSefazRequests.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [count] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(xmSefazRequests)
      .innerJoin(companies, eq(companies.id, xmSefazRequests.companyId))
      .where(where);
    return {
      total: count?.n ?? 0,
      items: rows.map(({ r, cnpj }) => ({
        id: r.id,
        companyId: r.companyId,
        cnpj,
        service: r.service,
        queryType: r.queryType,
        origin: r.origin,
        requestNsu: r.requestNsu,
        chNfe: r.chNfe,
        status: r.status,
        cStat: r.cStat,
        xMotivo: r.xMotivo,
        ultNsu: r.ultNsu,
        maxNsu: r.maxNsu,
        docCount: r.docCount,
        latencyMs: r.latencyMs,
        startedAt: r.startedAt.toISOString(),
        finishedAt: r.finishedAt?.toISOString() ?? null,
        errorMessage: r.errorMessage,
      })),
    };
  }
}
