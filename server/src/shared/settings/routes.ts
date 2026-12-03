import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAdmin, requireCustomer } from '../auth/auth-plugin.js';
import type { ModuleDeps } from '../module.js';
import { SettingsService } from './settings-service.js';

const patchBody = z.object({ manualCiencia: z.boolean() });

export async function registerSettingsRoutes(
  app: FastifyInstance,
  deps: ModuleDeps,
): Promise<void> {
  const service = new SettingsService(deps.db, deps.clock);

  app.get('/', async (request) => service.get(requireCustomer(request).tenantId));

  app.patch('/', { schema: { body: patchBody } }, async (request) => {
    const { tenantId } = requireAdmin(request);
    return service.update(tenantId, patchBody.parse(request.body));
  });
}
