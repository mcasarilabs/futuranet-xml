import type { JobDefinition } from '../../../shared/module.js';
import type { ServicesFor } from '../application/services.js';
import { ManifestationRepo } from '../infra/manifestation-repo.js';

/** Cross-tenant scheduler job (CLAUDE.md §2.6): sends due ciência lots per company. */
export function createCienciaJob(servicesFor: ServicesFor): JobDefinition {
  return {
    name: 'xml-manager.ciencia',
    async run(deps) {
      const services = servicesFor(deps);
      const due = await new ManifestationRepo(deps.db).listCompaniesWithDue(deps.clock.now());
      for (const c of due) {
        try {
          await services.ciencia.sendPendingForCompany(c.companyId);
        } catch (err) {
          deps.logger.error({ err, companyId: c.companyId }, 'ciencia failed');
        }
      }
    },
  };
}
