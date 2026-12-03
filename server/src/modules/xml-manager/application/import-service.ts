import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type { Database } from '../../../shared/db/client.js';
import { getCompanyForTenant } from '../../../shared/companies/company-service.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { IngestionService } from './ingestion-service.js';

export type ImportClassification =
  { kind: 'OK'; schema: string } | { kind: 'SKIP'; reason: 'INVALID_XML' | 'UNSUPPORTED_TYPE' };

const ROOTS: Record<string, { prefix: string; defaultVersion: string }> = {
  nfeProc: { prefix: 'procNFe', defaultVersion: '4.00' },
  procNFe: { prefix: 'procNFe', defaultVersion: '4.00' },
  resNFe: { prefix: 'resNFe', defaultVersion: '1.01' },
  resEvento: { prefix: 'resEvento', defaultVersion: '1.01' },
  procEventoNFe: { prefix: 'procEventoNFe', defaultVersion: '1.00' },
};

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true,
});

/** Maps an XML document to the synthetic schema name the ingestion pipeline classifies by. */
export function classifyImportXml(input: string): ImportClassification {
  const xml = (input.charCodeAt(0) === 0xfeff ? input.slice(1) : input).trim();
  if (xml === '' || XMLValidator.validate(xml) !== true) {
    return { kind: 'SKIP', reason: 'INVALID_XML' };
  }
  const parsed = parser.parse(xml) as Record<string, unknown>;
  const rootName = Object.keys(parsed).find((k) => !k.startsWith('?'));
  const spec = rootName ? ROOTS[rootName] : undefined;
  if (!rootName || !spec) return { kind: 'SKIP', reason: 'UNSUPPORTED_TYPE' };
  const root = parsed[rootName] as Record<string, unknown> | string;
  const versao =
    typeof root === 'object' && root !== null && typeof root['@_versao'] === 'string'
      ? root['@_versao']
      : spec.defaultVersion;
  return { kind: 'OK', schema: `${spec.prefix}_v${versao}.xsd` };
}

export interface ImportFile {
  fileName: string;
  content: Buffer;
}
export type ImportSkipReason = 'INVALID_XML' | 'UNSUPPORTED_TYPE' | 'NOT_XML' | 'INVALID_ZIP';
export interface ImportSkip {
  fileName: string;
  reason: ImportSkipReason;
  message: string;
}
export interface ImportResult {
  imported: number;
  duplicates: number;
  skipped: ImportSkip[];
}

const SKIP_MESSAGES: Record<ImportSkipReason, () => string> = {
  INVALID_XML: () => msg('import.invalidXml'),
  UNSUPPORTED_TYPE: () => msg('import.unsupportedType'),
  NOT_XML: () => msg('import.notXml'),
  INVALID_ZIP: () => msg('import.invalidZip'),
};

type CompanyCtx = { id: string; tenantId: string; cnpj: string };

export class ImportService {
  constructor(private readonly deps: { db: Database; ingestion: IngestionService }) {}

  async importFile(tenantId: string, companyId: string, file: ImportFile): Promise<ImportResult> {
    const company = await getCompanyForTenant(this.deps.db, tenantId, companyId);
    const totals: ImportResult = { imported: 0, duplicates: 0, skipped: [] };
    const ctx: CompanyCtx = { id: company.id, tenantId, cnpj: company.cnpj };
    const name = file.fileName.toLowerCase();
    if (name.endsWith('.xml')) {
      await this.importXml(ctx, file.fileName, file.content, totals);
    } else {
      this.skip(totals, file.fileName, 'NOT_XML');
    }
    return totals;
  }

  protected skip(totals: ImportResult, fileName: string, reason: ImportSkipReason): void {
    totals.skipped.push({ fileName, reason, message: SKIP_MESSAGES[reason]() });
  }

  protected async importXml(
    company: CompanyCtx,
    fileName: string,
    content: Buffer,
    totals: ImportResult,
  ): Promise<void> {
    const xml = content.toString('utf8');
    const classified = classifyImportXml(xml);
    if (classified.kind === 'SKIP') {
      this.skip(totals, fileName, classified.reason);
      return;
    }
    const { db, ingestion } = this.deps;
    const result = await db.transaction((tx) =>
      ingestion.ingest(
        tx,
        { tenantId: company.tenantId, companyId: company.id, cnpj: company.cnpj, source: 'IMPORT' },
        [{ nsu: null, schema: classified.schema, xml }],
      ),
    );
    await ingestion.publishAfterCommit(result);
    totals.imported += result.inserted;
    totals.duplicates += result.duplicates;
  }
}
