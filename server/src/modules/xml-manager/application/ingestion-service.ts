import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Clock } from '../../../shared/clock.js';
import type { Database } from '../../../shared/db/client.js';
import { tenantSettings } from '../../../shared/db/tables/tenant-settings.js';
import type { DocumentIngestedEvent, EventBus } from '../../../shared/events/event-bus.js';
import type { DocSource } from '../domain/document-types.js';
import { DocumentRepo } from '../infra/document-repo.js';
import { ManifestationRepo } from '../infra/manifestation-repo.js';
import { documentStorageKey, type XmlStorage } from '../infra/xml-storage.js';
import { classifySchema } from '../sefaz/classify.js';
import { emptyMetadata, extractMetadata } from '../sefaz/metadata.js';

export interface IngestInputDoc {
  nsu: number | null;
  schema: string;
  /** null when the docZip could not be decoded. */
  xml: string | null;
  rawBase64?: string;
}

export interface IngestResult {
  inserted: number;
  duplicates: number;
  documentIds: string[];
  cienciaEnqueued: number;
  /** One per inserted document; publish with publishAfterCommit once the caller has committed. */
  events: DocumentIngestedEvent[];
}

interface IngestCtx {
  tenantId: string;
  companyId: string;
  cnpj: string;
  source: DocSource;
}

export class IngestionService {
  constructor(
    private readonly deps: { db: Database; storage: XmlStorage; clock: Clock; eventBus: EventBus },
  ) {}

  /**
   * Stores each document: the file is written BEFORE the row is inserted, so a crash leaves at
   * worst an orphan file, never a row without its file. `tx` is the caller's transaction.
   */
  async ingest(tx: Database, ctx: IngestCtx, docs: IngestInputDoc[]): Promise<IngestResult> {
    const repo = new DocumentRepo(tx);
    const manifestations = new ManifestationRepo(tx);
    let manualCiencia: boolean | undefined;
    const result: IngestResult = {
      inserted: 0,
      duplicates: 0,
      documentIds: [],
      cienciaEnqueued: 0,
      events: [],
    };
    for (const doc of docs) {
      const content = doc.xml ?? doc.rawBase64;
      if (content === undefined) throw new Error('rawBase64 required when xml is null');
      const sha256 = createHash('sha256').update(content, 'utf8').digest('hex');
      const docType = doc.xml === null ? 'UNKNOWN' : classifySchema(doc.schema);
      const meta =
        doc.xml === null || docType === 'UNKNOWN'
          ? emptyMetadata()
          : extractMetadata(docType, doc.xml, ctx.cnpj);

      if (await repo.findExisting(ctx.tenantId, ctx.companyId, { nsu: doc.nsu, sha256 })) {
        result.duplicates++;
        continue;
      }
      const storageKey = documentStorageKey({
        tenantId: ctx.tenantId,
        cnpj: ctx.cnpj,
        docType,
        dhEmi: meta.dhEmi,
        chNFe: meta.chNFe,
        nsu: doc.nsu,
        tpEvento: meta.tpEvento,
        nSeqEvento: meta.nSeqEvento,
        sha256,
      });
      await this.deps.storage.put(storageKey, content);
      const id = await repo.insert(ctx.tenantId, {
        companyId: ctx.companyId,
        nsu: doc.nsu,
        schema: doc.schema,
        docType,
        chNfe: meta.chNFe,
        cnpjEmit: meta.cnpjEmit,
        cpfEmit: meta.cpfEmit,
        emitName: meta.emitName,
        emitIe: meta.emitIe,
        cnpjDest: meta.cnpjDest,
        dhEmi: meta.dhEmi,
        tpNf: meta.tpNf,
        nNf: meta.nNf,
        serie: meta.serie,
        vNf: meta.vNf,
        cSitNfe: meta.cSitNfe,
        nProt: meta.nProt,
        dhRecbto: meta.dhRecbto,
        tpEvento: meta.tpEvento,
        nSeqEvento: meta.nSeqEvento,
        xEvento: meta.xEvento,
        storageKey,
        sha256,
        sizeBytes: Buffer.byteLength(content),
        decodeFailed: doc.xml === null,
        source: ctx.source,
      });
      if (id === null) {
        result.duplicates++;
        continue;
      }
      result.inserted++;
      result.documentIds.push(id);
      if (meta.chNFe && docType === 'PROC_NFE') {
        await repo.linkSuperseded(ctx.tenantId, ctx.companyId, meta.chNFe, id);
      }
      if (meta.chNFe && docType === 'RES_NFE') {
        const [proc] = await repo.findByChNfe(ctx.tenantId, ctx.companyId, meta.chNFe, 'PROC_NFE');
        if (proc) await repo.setSupersededBy(ctx.tenantId, id, proc.id);
        if (meta.cSitNfe === 1) {
          if (manualCiencia === undefined) {
            const [settings] = await tx
              .select({ manual: tenantSettings.manualCiencia })
              .from(tenantSettings)
              .where(eq(tenantSettings.tenantId, ctx.tenantId));
            manualCiencia = settings?.manual ?? false;
          }
          if (!manualCiencia) {
            const queued = await manifestations.enqueue(ctx.tenantId, {
              companyId: ctx.companyId,
              chNfe: meta.chNFe,
              documentId: id,
              now: this.deps.clock.now(),
            });
            if (queued) result.cienciaEnqueued++;
          }
        }
      }
      result.events.push({
        type: 'xm.document.ingested',
        tenantId: ctx.tenantId,
        companyId: ctx.companyId,
        documentId: id,
        docType,
        chNFe: meta.chNFe,
      });
    }
    return result;
  }

  /** Callers publish only after their transaction committed. */
  async publishAfterCommit(result: IngestResult): Promise<void> {
    for (const event of result.events) await this.deps.eventBus.publish(event);
  }
}
