import type { ModuleDeps } from '../../../shared/module.js';
import type { XmlStorage } from '../infra/xml-storage.js';
import type { SefazTransport } from '../sefaz/transport.js';
import { DashboardService } from './dashboard-service.js';
import { ExportService } from './export-service.js';
import { ImportService } from './import-service.js';
import { LookupService } from './lookup-service.js';
import type { CertificateVault } from './sefaz-gateway.js';
import { buildXmlManagerServices, type XmlManagerServices } from './services.js';
import { SyncStateViewService } from './sync-state-view-service.js';

export interface XmlManagerOverrides {
  transport?: SefazTransport;
  storage?: XmlStorage;
  certificates?: CertificateVault;
  importMaxBytes?: number;
}

export interface XmlManagerApiServices extends XmlManagerServices {
  syncView: SyncStateViewService;
  importer: ImportService;
  lookup: LookupService;
  exporter: ExportService;
  dashboard: DashboardService;
  importMaxBytes: number;
}

export const DEFAULT_IMPORT_MAX_BYTES = 200 * 1024 * 1024;

export function buildXmlManagerApiServices(
  deps: ModuleDeps,
  overrides: XmlManagerOverrides = {},
): XmlManagerApiServices {
  const { importMaxBytes, ...serviceOverrides } = overrides;
  const base = buildXmlManagerServices(deps, serviceOverrides);
  const { db, clock, config, logger } = deps;
  return {
    ...base,
    syncView: new SyncStateViewService({ db, clock, config }),
    importer: new ImportService({ db, ingestion: base.ingestion }),
    lookup: new LookupService({
      db,
      clock,
      config,
      gateway: base.gateway,
      ingestion: base.ingestion,
      logger,
    }),
    dashboard: new DashboardService({ db, clock }),
    exporter: new ExportService({ db, storage: base.storage, clock, logger }),
    importMaxBytes: importMaxBytes ?? DEFAULT_IMPORT_MAX_BYTES,
  };
}
