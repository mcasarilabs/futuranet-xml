import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAdmin, requireCustomer } from '../../../shared/auth/auth-plugin.js';
import type { ModuleDeps } from '../../../shared/module.js';
import type { XmlManagerApiServices } from '../application/container.js';

const idParams = z.object({ id: z.uuid() });
const resyncBody = z.object({ ultNsu: z.unknown() });

export async function registerSyncRoutes(
  app: FastifyInstance,
  _deps: ModuleDeps,
  s: XmlManagerApiServices,
): Promise<void> {
  app.get('/companies/:id/sync-state', { schema: { params: idParams } }, async (request) => {
    const { tenantId } = requireCustomer(request);
    return s.syncView.getView(tenantId, idParams.parse(request.params).id);
  });

  app.post('/companies/:id/actions/resume', { schema: { params: idParams } }, async (request) => {
    const { tenantId } = requireAdmin(request);
    const { id } = idParams.parse(request.params);
    await s.syncAdmin.resume(tenantId, id);
    return s.syncView.getView(tenantId, id);
  });

  app.post(
    '/companies/:id/actions/resync',
    { schema: { params: idParams, body: resyncBody } },
    async (request) => {
      const { tenantId } = requireAdmin(request);
      const { id } = idParams.parse(request.params);
      await s.syncAdmin.resync(tenantId, id, resyncBody.parse(request.body).ultNsu as number);
      return s.syncView.getView(tenantId, id);
    },
  );

  app.post(
    '/companies/:id/actions/accept-large-gap',
    { schema: { params: idParams } },
    async (request) => {
      const { tenantId } = requireAdmin(request);
      const { id } = idParams.parse(request.params);
      await s.syncAdmin.acceptLargeGap(tenantId, id);
      return s.syncView.getView(tenantId, id);
    },
  );
}
