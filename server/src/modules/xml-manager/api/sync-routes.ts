import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireCustomer } from '../../../shared/auth/auth-plugin.js';
import type { ModuleDeps } from '../../../shared/module.js';
import type { XmlManagerApiServices } from '../application/container.js';

const idParams = z.object({ id: z.uuid() });

export async function registerSyncRoutes(
  app: FastifyInstance,
  _deps: ModuleDeps,
  s: XmlManagerApiServices,
): Promise<void> {
  app.get('/companies/:id/sync-state', { schema: { params: idParams } }, async (request) => {
    const { tenantId } = requireCustomer(request);
    return s.syncView.getView(tenantId, idParams.parse(request.params).id);
  });
}
