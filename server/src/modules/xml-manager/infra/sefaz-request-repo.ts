import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import type { Database } from '../../../shared/db/client.js';
import type { QueryType, RequestOrigin } from '../domain/document-types.js';
import { xmSefazRequests } from './tables.js';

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
}
