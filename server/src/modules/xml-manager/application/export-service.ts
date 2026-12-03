import * as archiverModule from 'archiver';
import type { Archiver } from 'archiver';
import type { Readable } from 'node:stream';
import type { Logger } from 'pino';
import type { Clock } from '../../../shared/clock.js';
import type { Database } from '../../../shared/db/client.js';
import { AppError } from '../../../shared/http/errors.js';
import { formatDateTimePt, msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { DocType } from '../domain/document-types.js';
import { DocumentRepo, type DocumentFilter } from '../infra/document-repo.js';
import type { XmlStorage } from '../infra/xml-storage.js';

export const MAX_EXPORT_FILES = 5000;

const FOLDER: Record<DocType, string> = {
  PROC_NFE: 'nfe',
  RES_NFE: 'resumos',
  RES_EVENTO: 'eventos',
  PROC_EVENTO: 'eventos',
  UNKNOWN: 'outros',
};

/** `27/11/2026 09:00` → `20261127-0900`. */
function fileStamp(d: Date): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2})$/.exec(formatDateTimePt(d));
  if (!m) throw new Error('unexpected date format');
  return `${m[3]}${m[2]}${m[1]}-${m[4]}${m[5]}`;
}

export class ExportService {
  private readonly docs: DocumentRepo;
  private readonly maxFiles: number;

  constructor(
    private readonly deps: {
      db: Database;
      storage: XmlStorage;
      clock: Clock;
      maxFiles?: number;
      logger?: Logger;
    },
  ) {
    this.docs = new DocumentRepo(deps.db);
    this.maxFiles = deps.maxFiles ?? MAX_EXPORT_FILES;
  }

  async createZip(
    tenantId: string,
    sel: { ids?: string[]; filter?: DocumentFilter },
  ): Promise<{ fileName: string; count: number; stream: Readable }> {
    const rows = await this.docs.listForExport(tenantId, sel, this.maxFiles + 1);
    if (sel.ids && rows.length !== new Set(sel.ids).size) {
      throw new AppError('NOT_FOUND', msg('export.notFound'), 404);
    }
    if (rows.length > this.maxFiles) {
      throw new AppError(
        'VALIDATION_FAILED',
        msg('export.tooMany', { max: this.maxFiles.toLocaleString('pt-BR') }),
        400,
        { limit: this.maxFiles, count: '>' },
      );
    }
    if (rows.length === 0) throw new AppError('VALIDATION_FAILED', msg('export.empty'), 400);

    const { ZipArchive } = archiverModule as unknown as { ZipArchive: new () => Archiver };
    const archive = new ZipArchive();
    const { storage, logger } = this.deps;
    void (async () => {
      try {
        for (const r of rows) {
          const suffix = r.tpEvento ? `-${r.tpEvento}-${r.nSeqEvento}` : '';
          const name = `${r.companyCnpj}/${FOLDER[r.docType]}/${r.chNfe ?? r.id}${suffix}.xml`;
          archive.append(await storage.get(r.storageKey), { name });
        }
        await archive.finalize();
      } catch (err) {
        logger?.error({ err }, 'zip export failed');
        archive.abort();
      }
    })();
    return {
      fileName: `xmls-${fileStamp(this.deps.clock.now())}.zip`,
      count: rows.length,
      stream: archive,
    };
  }
}
