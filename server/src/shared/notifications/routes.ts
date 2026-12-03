import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireCustomer } from '../auth/auth-plugin.js';
import type { ModuleDeps } from '../module.js';
import { NotificationService } from './notification-service.js';

const listQuery = z.object({
  unreadOnly: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const idParams = z.object({ id: z.uuid() });

export async function registerNotificationRoutes(
  app: FastifyInstance,
  deps: ModuleDeps,
): Promise<void> {
  const service = new NotificationService(deps.db, deps.clock);

  app.get('/', { schema: { querystring: listQuery } }, async (request) => {
    const { tenantId } = requireCustomer(request);
    const q = listQuery.parse(request.query);
    const result = await service.list(tenantId, {
      unreadOnly: q.unreadOnly === 'true',
      page: q.page,
      pageSize: q.pageSize,
    });
    return { ...result, page: q.page, pageSize: q.pageSize };
  });

  app.post('/:id/read', { schema: { params: idParams } }, async (request, reply) => {
    const { tenantId } = requireCustomer(request);
    await service.markRead(tenantId, idParams.parse(request.params).id);
    return reply.code(204).send();
  });
}
