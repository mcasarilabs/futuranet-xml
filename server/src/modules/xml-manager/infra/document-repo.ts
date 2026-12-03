import {
  type SQL,
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  or,
  sql,
} from 'drizzle-orm';
import { companies } from '../../../shared/companies/tables.js';
import type { Database } from '../../../shared/db/client.js';
import type { DocSource, DocType } from '../domain/document-types.js';
import { xmDocuments, xmManifestations } from './tables.js';

export type DocumentRow = typeof xmDocuments.$inferSelect;
export type NewDocument = Omit<
  typeof xmDocuments.$inferInsert,
  'id' | 'tenantId' | 'createdAt' | 'updatedAt'
>;

export type CienciaStatus = 'PENDING' | 'SENT' | 'REGISTERED' | 'DUPLICATE' | 'REJECTED' | 'FAILED';

export interface DocumentFilter {
  companyId?: string;
  from?: Date;
  to?: Date;
  chNFe?: string;
  emitter?: string;
  docTypes?: DocType[];
  cSitNfe?: 1 | 2 | 3;
  cienciaStatus?: CienciaStatus | 'NONE';
  includeSuperseded?: boolean;
  sort?: 'dhEmi' | 'createdAt';
}

export interface DocumentListItem {
  id: string;
  companyId: string;
  companyCnpj: string;
  docType: DocType;
  chNFe: string | null;
  nsu: number | null;
  nNF: string | null;
  serie: string | null;
  emitCnpj: string | null;
  emitName: string | null;
  dhEmi: string | null;
  vNf: string | null;
  cSitNfe: number | null;
  tpEvento: string | null;
  xEvento: string | null;
  source: DocSource;
  cienciaStatus: CienciaStatus | null;
  createdAt: string;
}

export interface DocumentDetail extends DocumentListItem {
  schema: string;
  emitIe: string | null;
  cnpjDest: string | null;
  tpNf: number | null;
  nProt: string | null;
  dhRecbto: string | null;
  nSeqEvento: number | null;
  sha256: string;
  sizeBytes: number;
  supersededBy: string | null;
  related: DocumentListItem[];
}

interface JoinedRow {
  d: DocumentRow;
  companyCnpj: string;
  cienciaStatus: CienciaStatus | null;
}

function toListItem({ d, companyCnpj, cienciaStatus }: JoinedRow): DocumentListItem {
  return {
    id: d.id,
    companyId: d.companyId,
    companyCnpj,
    docType: d.docType,
    chNFe: d.chNfe,
    nsu: d.nsu,
    nNF: d.nNf,
    serie: d.serie,
    emitCnpj: d.cnpjEmit ?? d.cpfEmit,
    emitName: d.emitName,
    dhEmi: d.dhEmi?.toISOString() ?? null,
    vNf: d.vNf,
    cSitNfe: d.cSitNfe,
    tpEvento: d.tpEvento,
    xEvento: d.xEvento,
    source: d.source,
    cienciaStatus,
    createdAt: d.createdAt.toISOString(),
  };
}

/** Document persistence. Every read is scoped by tenant. `db` may be a transaction. */
export class DocumentRepo {
  constructor(private readonly db: Database) {}

  /** A stored row with the same NSU (when given) OR the same sha256 for this company. */
  async findExisting(
    tenantId: string,
    companyId: string,
    k: { nsu: number | null; sha256: string },
  ): Promise<{ id: string } | null> {
    const [row] = await this.db
      .select({ id: xmDocuments.id })
      .from(xmDocuments)
      .where(
        and(
          eq(xmDocuments.tenantId, tenantId),
          eq(xmDocuments.companyId, companyId),
          or(
            k.nsu !== null ? eq(xmDocuments.nsu, k.nsu) : undefined,
            eq(xmDocuments.sha256, k.sha256),
          ),
        ),
      );
    return row ?? null;
  }

  /** Idempotent: ON CONFLICT DO NOTHING (both unique indexes); null when a duplicate was hit. */
  async insert(tenantId: string, doc: NewDocument): Promise<string | null> {
    const rows = await this.db
      .insert(xmDocuments)
      .values({ ...doc, tenantId })
      .onConflictDoNothing()
      .returning({ id: xmDocuments.id });
    return rows[0]?.id ?? null;
  }

  async getById(tenantId: string, id: string): Promise<DocumentRow | null> {
    const [row] = await this.db
      .select()
      .from(xmDocuments)
      .where(and(eq(xmDocuments.id, id), eq(xmDocuments.tenantId, tenantId)));
    return row ?? null;
  }

  async findByChNfe(
    tenantId: string,
    companyId: string,
    chNfe: string,
    docType?: DocType,
  ): Promise<DocumentRow[]> {
    return this.db
      .select()
      .from(xmDocuments)
      .where(
        and(
          eq(xmDocuments.tenantId, tenantId),
          eq(xmDocuments.companyId, companyId),
          eq(xmDocuments.chNfe, chNfe),
          docType ? eq(xmDocuments.docType, docType) : undefined,
        ),
      );
  }

  /** Points every still-unlinked RES_NFE of this key at the full PROC_NFE. Returns the count. */
  async linkSuperseded(
    tenantId: string,
    companyId: string,
    chNfe: string,
    procId: string,
  ): Promise<number> {
    const rows = await this.db
      .update(xmDocuments)
      .set({ supersededBy: procId })
      .where(
        and(
          eq(xmDocuments.tenantId, tenantId),
          eq(xmDocuments.companyId, companyId),
          eq(xmDocuments.chNfe, chNfe),
          eq(xmDocuments.docType, 'RES_NFE'),
          isNull(xmDocuments.supersededBy),
        ),
      )
      .returning({ id: xmDocuments.id });
    return rows.length;
  }

  async setSupersededBy(tenantId: string, id: string, procId: string): Promise<void> {
    await this.db
      .update(xmDocuments)
      .set({ supersededBy: procId })
      .where(and(eq(xmDocuments.id, id), eq(xmDocuments.tenantId, tenantId)));
  }

  private joined() {
    return this.db
      .select({
        d: xmDocuments,
        companyCnpj: companies.cnpj,
        cienciaStatus: xmManifestations.status,
      })
      .from(xmDocuments)
      .innerJoin(
        companies,
        and(eq(companies.id, xmDocuments.companyId), eq(companies.tenantId, xmDocuments.tenantId)),
      )
      .leftJoin(
        xmManifestations,
        and(
          eq(xmManifestations.companyId, xmDocuments.companyId),
          eq(xmManifestations.chNfe, xmDocuments.chNfe),
          eq(xmManifestations.tpEvento, '210210'),
        ),
      );
  }

  private conditions(tenantId: string, f: DocumentFilter): SQL | undefined {
    const c: (SQL | undefined)[] = [eq(xmDocuments.tenantId, tenantId)];
    if (f.companyId) c.push(eq(xmDocuments.companyId, f.companyId));
    if (f.from) c.push(gte(xmDocuments.dhEmi, f.from));
    if (f.to) c.push(lt(xmDocuments.dhEmi, f.to));
    if (f.chNFe) c.push(eq(xmDocuments.chNfe, f.chNFe));
    if (f.emitter) {
      const e = f.emitter.trim();
      if (/^\d+$/.test(e)) {
        c.push(
          or(
            sql`${xmDocuments.cnpjEmit} like ${e + '%'}`,
            sql`${xmDocuments.cpfEmit} like ${e + '%'}`,
          ),
        );
      } else {
        c.push(ilike(xmDocuments.emitName, `%${e.replace(/[\\%_]/g, '\\$&')}%`));
      }
    }
    if (f.docTypes?.length) c.push(inArray(xmDocuments.docType, f.docTypes));
    if (f.cSitNfe) c.push(eq(xmDocuments.cSitNfe, f.cSitNfe));
    if (f.cienciaStatus === 'NONE') c.push(isNull(xmManifestations.id));
    else if (f.cienciaStatus) c.push(eq(xmManifestations.status, f.cienciaStatus));
    if (!f.includeSuperseded) c.push(isNull(xmDocuments.supersededBy));
    return and(...c);
  }

  async search(
    tenantId: string,
    f: DocumentFilter,
    page: number,
    pageSize: number,
  ): Promise<{ items: DocumentListItem[]; total: number }> {
    const where = this.conditions(tenantId, f);
    const order =
      f.sort === 'createdAt'
        ? [desc(xmDocuments.createdAt)]
        : [sql`${xmDocuments.dhEmi} desc nulls last`, desc(xmDocuments.createdAt)];
    const rows = await this.joined()
      .where(where)
      .orderBy(...order, asc(xmDocuments.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const [count] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(xmDocuments)
      .innerJoin(
        companies,
        and(eq(companies.id, xmDocuments.companyId), eq(companies.tenantId, xmDocuments.tenantId)),
      )
      .leftJoin(
        xmManifestations,
        and(
          eq(xmManifestations.companyId, xmDocuments.companyId),
          eq(xmManifestations.chNfe, xmDocuments.chNfe),
          eq(xmManifestations.tpEvento, '210210'),
        ),
      )
      .where(where);
    return { items: rows.map(toListItem), total: count?.n ?? 0 };
  }

  async getByIdWithCompany(
    tenantId: string,
    id: string,
  ): Promise<(DocumentRow & { companyCnpj: string }) | null> {
    const [row] = await this.db
      .select({ d: xmDocuments, companyCnpj: companies.cnpj })
      .from(xmDocuments)
      .innerJoin(
        companies,
        and(eq(companies.id, xmDocuments.companyId), eq(companies.tenantId, xmDocuments.tenantId)),
      )
      .where(and(eq(xmDocuments.id, id), eq(xmDocuments.tenantId, tenantId)));
    return row ? { ...row.d, companyCnpj: row.companyCnpj } : null;
  }

  async getDetail(tenantId: string, id: string): Promise<DocumentDetail | null> {
    const [row] = await this.joined().where(
      and(eq(xmDocuments.id, id), eq(xmDocuments.tenantId, tenantId)),
    );
    if (!row) return null;
    const d = row.d;
    let related: DocumentListItem[] = [];
    if (d.chNfe) {
      const rel = await this.joined()
        .where(
          and(
            eq(xmDocuments.tenantId, tenantId),
            eq(xmDocuments.companyId, d.companyId),
            eq(xmDocuments.chNfe, d.chNfe),
            sql`${xmDocuments.id} <> ${d.id}`,
          ),
        )
        .orderBy(asc(xmDocuments.createdAt), asc(xmDocuments.id));
      related = rel.map(toListItem);
    }
    return {
      ...toListItem(row),
      schema: d.schema,
      emitIe: d.emitIe,
      cnpjDest: d.cnpjDest,
      tpNf: d.tpNf,
      nProt: d.nProt,
      dhRecbto: d.dhRecbto?.toISOString() ?? null,
      nSeqEvento: d.nSeqEvento,
      sha256: d.sha256,
      sizeBytes: d.sizeBytes,
      supersededBy: d.supersededBy,
      related,
    };
  }

  /** Rows to export: explicit ids (superseded rows allowed) or a filter. At most `limit` rows. */
  async listForExport(
    tenantId: string,
    sel: { ids?: string[]; filter?: DocumentFilter },
    limit: number,
  ): Promise<
    {
      id: string;
      companyCnpj: string;
      docType: DocType;
      chNfe: string | null;
      tpEvento: string | null;
      nSeqEvento: number | null;
      storageKey: string;
    }[]
  > {
    const where = sel.ids
      ? and(eq(xmDocuments.tenantId, tenantId), inArray(xmDocuments.id, sel.ids))
      : this.conditions(tenantId, sel.filter ?? {});
    const rows = await this.joined()
      .where(where)
      .orderBy(
        sql`${xmDocuments.dhEmi} desc nulls last`,
        desc(xmDocuments.createdAt),
        asc(xmDocuments.id),
      )
      .limit(limit);
    return rows.map(({ d, companyCnpj }) => ({
      id: d.id,
      companyCnpj,
      docType: d.docType,
      chNfe: d.chNfe,
      tpEvento: d.tpEvento,
      nSeqEvento: d.nSeqEvento,
      storageKey: d.storageKey,
    }));
  }
}
