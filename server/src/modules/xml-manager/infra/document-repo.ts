import { and, eq, isNull, or } from 'drizzle-orm';
import type { Database } from '../../../shared/db/client.js';
import type { DocType } from '../domain/document-types.js';
import { xmDocuments } from './tables.js';

export type DocumentRow = typeof xmDocuments.$inferSelect;
export type NewDocument = Omit<
  typeof xmDocuments.$inferInsert,
  'id' | 'tenantId' | 'createdAt' | 'updatedAt'
>;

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
}
