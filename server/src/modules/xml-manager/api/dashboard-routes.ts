import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireCustomer } from '../../../shared/auth/auth-plugin.js';
import { AppError } from '../../../shared/http/errors.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { ModuleDeps } from '../../../shared/module.js';
import type { XmlManagerApiServices } from '../application/container.js';
import { currentMonthSaoPaulo, isValidPeriod } from '../domain/period.js';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const query = z.object({
  companyId: z.uuid().optional(),
  from: day.optional(),
  to: day.optional(),
});

export async function registerDashboardRoutes(
  app: FastifyInstance,
  deps: ModuleDeps,
  s: XmlManagerApiServices,
): Promise<void> {
  app.get('/dashboard', { schema: { querystring: query } }, async (request) => {
    const { tenantId } = requireCustomer(request);
    const q = query.parse(request.query);
    if ((q.from === undefined) !== (q.to === undefined)) {
      throw new AppError('VALIDATION_FAILED', msg('period.invalid'), 400);
    }
    let period = currentMonthSaoPaulo(deps.clock.now());
    if (q.from !== undefined && q.to !== undefined) {
      if (!isValidPeriod(q.from, q.to)) {
        throw new AppError('VALIDATION_FAILED', msg('period.invalid'), 400);
      }
      period = { fromDay: q.from, toDay: q.to };
    }
    return s.dashboard.get(tenantId, { companyId: q.companyId, ...period });
  });
}
