import { readFileSync } from 'node:fs';
import { CertificateService } from '../../../shared/companies/certificate-service.js';
import type { ModuleDeps } from '../../../shared/module.js';
import { FsXmlStorage, type XmlStorage } from '../infra/xml-storage.js';
import { HttpsSefazTransport } from '../sefaz/https-transport.js';
import type { SefazTransport } from '../sefaz/transport.js';
import { CienciaService } from './ciencia-service.js';
import { CompanySyncAdminService } from './company-sync-admin-service.js';
import { DistSyncService } from './dist-sync-service.js';
import { GapRecoveryService } from './gap-recovery-service.js';
import { IngestionService } from './ingestion-service.js';
import { type CertificateVault, SefazGateway } from './sefaz-gateway.js';

export interface XmlManagerServices {
  gateway: SefazGateway;
  ingestion: IngestionService;
  distSync: DistSyncService;
  ciencia: CienciaService;
  gapRecovery: GapRecoveryService;
  syncAdmin: CompanySyncAdminService;
  storage: XmlStorage;
  certificates: CertificateVault;
}

export type ServicesFor = (deps: ModuleDeps) => XmlManagerServices;

/** Reads the ICP-Brasil CA bundle only when the first SEFAZ request is made. */
function lazyHttpsTransport(caPath: string): SefazTransport {
  let inner: HttpsSefazTransport | undefined;
  return {
    post(req) {
      inner ??= new HttpsSefazTransport(readFileSync(caPath));
      return inner.post(req);
    },
  };
}

export function buildXmlManagerServices(
  deps: ModuleDeps,
  overrides: {
    transport?: SefazTransport;
    storage?: XmlStorage;
    certificates?: CertificateVault;
  } = {},
): XmlManagerServices {
  const { db, clock, config, eventBus, logger } = deps;
  const certificates = overrides.certificates ?? new CertificateService({ db, config });
  const storage = overrides.storage ?? new FsXmlStorage(config.xmlStorageDir);
  const transport = overrides.transport ?? lazyHttpsTransport(config.icpBrasilCaPath);
  const gateway = new SefazGateway({ db, clock, config, transport, certificates });
  const ingestion = new IngestionService({ db, storage, clock, eventBus });
  return {
    gateway,
    ingestion,
    distSync: new DistSyncService({ db, clock, config, gateway, ingestion, logger }),
    ciencia: new CienciaService({ db, clock, config, gateway, certificates, logger }),
    gapRecovery: new GapRecoveryService({ db, clock, config, gateway, ingestion, logger }),
    syncAdmin: new CompanySyncAdminService({ db, clock, config }),
    storage,
    certificates,
  };
}
