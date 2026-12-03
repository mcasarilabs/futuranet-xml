import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireCustomer } from '../../../shared/auth/auth-plugin.js';
import { getCompanyForTenant } from '../../../shared/companies/company-service.js';
import type { ModuleDeps } from '../../../shared/module.js';
import type { XmlManagerApiServices } from '../application/container.js';
import { recoveryProgress } from '../application/sync-state-view-service.js';
import { type RecoveryItem, RecoveryQueueRepo } from '../infra/recovery-queue-repo.js';

const idParams = z.object({ id: z.uuid() });
const listQuery = z.object({
  status: z.enum(['PENDING', 'RECOVERED', 'NOT_FOUND_DISCARDED', 'FAILED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export interface RecoveryItemView {
  id: string;
  nsu: number;
  status: RecoveryItem['status'];
  retryCount: number;
  nextAttemptAt: string | null;
  lastCStat: string | null;
  lastXMotivo: string | null;
  documentId: string | null;
}

const toView = (i: RecoveryItem): RecoveryItemView => ({
  id: i.id,
  nsu: i.nsu,
  status: i.status,
  retryCount: i.retryCount,
  nextAttemptAt: i.nextAttemptAt?.toISOString() ?? null,
  lastCStat: i.lastCStat,
  lastXMotivo: i.lastXMotivo,
  documentId: i.documentId,
});

export async function registerRecoveryRoutes(
  app: FastifyInstance,
  deps: ModuleDeps,
  _s: XmlManagerApiServices,
): Promise<void> {
  const repo = new RecoveryQueueRepo(deps.db);

  app.get(
    '/companies/:id/recovery-queue',
    { schema: { params: idParams, querystring: listQuery } },
    async (request) => {
      const { tenantId } = requireCustomer(request);
      const { id } = idParams.parse(request.params);
      const q = listQuery.parse(request.query);
      await getCompanyForTenant(deps.db, tenantId, id);
      const paged = await repo.listPaged(tenantId, id, q);
      const counts = await repo.countByStatus(tenantId, id);
      const progress = (await recoveryProgress(deps.db, tenantId, [id])).get(id);
      return {
        items: paged.items.map(toView),
        page: paged.page,
        pageSize: paged.pageSize,
        total: paged.total,
        summary: {
          pending: counts.PENDING,
          recovered: counts.RECOVERED,
          notFoundDiscarded: counts.NOT_FOUND_DISCARDED,
          failed: counts.FAILED,
          targetNsu: progress?.targetNsu ?? null,
        },
      };
    },
  );
}
