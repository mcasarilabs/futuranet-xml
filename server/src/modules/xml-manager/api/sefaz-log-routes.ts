import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireCustomer } from '../../../shared/auth/auth-plugin.js';
import { getCompanyForTenant } from '../../../shared/companies/company-service.js';
import { AppError } from '../../../shared/http/errors.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { ModuleDeps } from '../../../shared/module.js';
import type { XmlManagerApiServices } from '../application/container.js';
import { QUERY_TYPES } from '../domain/document-types.js';
import { dayRangeSaoPaulo, isValidPeriod } from '../domain/period.js';
import { SefazRequestRepo } from '../infra/sefaz-request-repo.js';

const listQuery = z.object({
  companyId: z.uuid().optional(),
  queryType: z.enum(QUERY_TYPES).optional(),
  cStat: z.string().min(1).max(10).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export async function registerSefazLogRoutes(
  app: FastifyInstance,
  deps: ModuleDeps,
  _s: XmlManagerApiServices,
): Promise<void> {
  const repo = new SefazRequestRepo(deps.db);

  app.get('/sefaz-requests', { schema: { querystring: listQuery } }, async (request) => {
    const { tenantId } = requireCustomer(request);
    const q = listQuery.parse(request.query);
    if (q.companyId) await getCompanyForTenant(deps.db, tenantId, q.companyId);
    let from: Date | undefined;
    let to: Date | undefined;
    if (q.from !== undefined || q.to !== undefined) {
      const fromDay = q.from ?? '2000-01-01';
      const toDay = q.to ?? '2999-12-31';
      if (
        (q.from !== undefined && q.to !== undefined && !isValidPeriod(fromDay, toDay)) ||
        (q.from === undefined && !isValidPeriod(toDay, toDay)) ||
        (q.to === undefined && !isValidPeriod(fromDay, fromDay))
      ) {
        throw new AppError('VALIDATION_FAILED', msg('period.invalid'), 400);
      }
      const range = dayRangeSaoPaulo(fromDay, toDay);
      if (q.from !== undefined) from = range.from;
      if (q.to !== undefined) to = range.to;
    }
    const { items, total } = await repo.listPaged(
      tenantId,
      { companyId: q.companyId, queryType: q.queryType, cStat: q.cStat, from, to },
      q.page,
      q.pageSize,
    );
    return { items, page: q.page, pageSize: q.pageSize, total };
  });
}
