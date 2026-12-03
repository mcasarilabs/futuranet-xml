import type { ModuleDefinition } from '../../shared/module.js';
import { registerDashboardRoutes } from './api/dashboard-routes.js';
import { registerDocumentRoutes } from './api/documents-routes.js';
import { registerImportRoutes } from './api/import-routes.js';
import { registerLookupRoutes } from './api/lookup-routes.js';
import { registerRecoveryRoutes } from './api/recovery-routes.js';
import { registerSefazLogRoutes } from './api/sefaz-log-routes.js';
import { registerSyncRoutes } from './api/sync-routes.js';
import { buildXmlManagerApiServices, type XmlManagerOverrides } from './application/container.js';
import { xmlManagerWorkerJob } from './jobs/scheduler.js';

export type { XmlManagerOverrides } from './application/container.js';

/** Public entry of the xml-manager module. Other modules may import only this file. */
export function createXmlManagerModule(overrides: XmlManagerOverrides = {}): ModuleDefinition {
  return {
    name: 'xml-manager',
    async registerRoutes(app, deps) {
      const services = buildXmlManagerApiServices(deps, overrides);
      await registerSyncRoutes(app, deps, services);
      await registerRecoveryRoutes(app, deps, services);
      await registerLookupRoutes(app, deps, services);
      await registerSefazLogRoutes(app, deps, services);
      await registerDocumentRoutes(app, deps, services);
      await registerImportRoutes(app, deps, services);
      await registerDashboardRoutes(app, deps, services);
    },
    jobs: [xmlManagerWorkerJob],
  };
}

export const xmlManagerModule: ModuleDefinition = createXmlManagerModule();
