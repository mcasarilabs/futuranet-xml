import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireCustomer } from '../../../shared/auth/auth-plugin.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { ModuleDeps } from '../../../shared/module.js';
import type { XmlManagerApiServices } from '../application/container.js';

const idParams = z.object({ id: z.uuid() });
const body = z.object({ chNFe: z.string() });

export async function registerLookupRoutes(
  app: FastifyInstance,
  _deps: ModuleDeps,
  s: XmlManagerApiServices,
): Promise<void> {
  app.post(
    '/companies/:id/lookups/access-key',
    { schema: { params: idParams, body } },
    async (request) => {
      const { tenantId } = requireCustomer(request);
      const { id } = idParams.parse(request.params);
      const result = await s.lookup.lookupByAccessKey(tenantId, id, body.parse(request.body).chNFe);
      if (result.kind === 'FOUND') return { status: 'FOUND', documentId: result.documentId };
      const message =
        result.cStat === '137'
          ? msg('lookup.notFound137')
          : result.cStat === 'TRANSPORT_ERROR'
            ? result.xMotivo
            : msg('lookup.rejected', { xMotivo: result.xMotivo, cStat: result.cStat });
      return { status: 'NOT_FOUND', cStat: result.cStat, message };
    },
  );
}
