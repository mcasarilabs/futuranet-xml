import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireCustomer } from '../../../shared/auth/auth-plugin.js';
import { getCompanyForTenant } from '../../../shared/companies/company-service.js';
import { AppError } from '../../../shared/http/errors.js';
import { msg } from '../../../shared/i18n/messages.pt-BR.js';
import type { ModuleDeps } from '../../../shared/module.js';
import type { XmlManagerApiServices } from '../application/container.js';
import { DOC_TYPES } from '../domain/document-types.js';
import { dayRangeSaoPaulo, isValidPeriod } from '../domain/period.js';
import { DocumentRepo, type DocumentFilter } from '../infra/document-repo.js';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const documentQuerySchema = z.object({
  companyId: z.uuid().optional(),
  from: day.optional(),
  to: day.optional(),
  chNFe: z
    .string()
    .regex(/^\d{44}$/)
    .optional(),
  emitter: z.string().min(1).max(100).optional(),
  docType: z
    .string()
    .transform((v) => v.split(','))
    .pipe(z.array(z.enum(DOC_TYPES)).min(1))
    .optional(),
  cSitNFe: z.coerce
    .number()
    .pipe(z.union([z.literal(1), z.literal(2), z.literal(3)]))
    .optional(),
  cienciaStatus: z
    .enum(['PENDING', 'SENT', 'REGISTERED', 'DUPLICATE', 'REJECTED', 'FAILED', 'NONE'])
    .optional(),
  includeSuperseded: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export function toDocumentFilter(q: z.infer<typeof documentQuerySchema>): DocumentFilter {
  if (q.from !== undefined && q.to !== undefined && !isValidPeriod(q.from, q.to)) {
    throw new AppError('VALIDATION_FAILED', msg('period.invalid'), 400);
  }
  if (
    (q.from !== undefined && !isValidPeriod(q.from, q.from)) ||
    (q.to !== undefined && !isValidPeriod(q.to, q.to))
  ) {
    throw new AppError('VALIDATION_FAILED', msg('period.invalid'), 400);
  }
  const f: DocumentFilter = {
    companyId: q.companyId,
    chNFe: q.chNFe,
    emitter: q.emitter,
    docTypes: q.docType,
    cSitNfe: q.cSitNFe,
    cienciaStatus: q.cienciaStatus,
    includeSuperseded: q.includeSuperseded === 'true',
  };
  if (q.from !== undefined) f.from = dayRangeSaoPaulo(q.from, q.from).from;
  if (q.to !== undefined) f.to = dayRangeSaoPaulo(q.to, q.to).to;
  return f;
}

const idParams = z.object({ id: z.uuid() });

export async function registerDocumentRoutes(
  app: FastifyInstance,
  deps: ModuleDeps,
  s: XmlManagerApiServices,
): Promise<void> {
  const repo = new DocumentRepo(deps.db);

  const exportFilterSchema = documentQuerySchema.omit({ page: true, pageSize: true });
  const exportBody = z.object({
    ids: z.array(z.uuid()).min(1).max(5000).optional(),
    filter: exportFilterSchema.optional(),
  });

  app.post('/documents/export', { schema: { body: exportBody } }, async (request, reply) => {
    const { tenantId } = requireCustomer(request);
    const body = request.body as z.infer<typeof exportBody>;
    if ((body.ids === undefined) === (body.filter === undefined)) {
      throw new AppError('VALIDATION_FAILED', msg('export.selectionRequired'), 400);
    }
    let sel: { ids?: string[]; filter?: DocumentFilter };
    if (body.ids) sel = { ids: body.ids };
    else {
      const f = body.filter!;
      if (f.companyId) await getCompanyForTenant(deps.db, tenantId, f.companyId);
      sel = { filter: toDocumentFilter({ ...f, page: 1, pageSize: 1 }) };
    }
    const { fileName, stream } = await s.exporter.createZip(tenantId, sel);
    return reply
      .header('content-type', 'application/zip')
      .header('content-disposition', `attachment; filename="${fileName}"`)
      .send(stream);
  });

  app.get('/documents', { schema: { querystring: documentQuerySchema } }, async (request) => {
    const { tenantId } = requireCustomer(request);
    const q = request.query as z.infer<typeof documentQuerySchema>; // already parsed by the validator
    if (q.companyId) await getCompanyForTenant(deps.db, tenantId, q.companyId);
    const { items, total } = await repo.search(tenantId, toDocumentFilter(q), q.page, q.pageSize);
    return { items, page: q.page, pageSize: q.pageSize, total };
  });

  app.get('/documents/:id', { schema: { params: idParams } }, async (request) => {
    const { tenantId } = requireCustomer(request);
    const detail = await repo.getDetail(tenantId, idParams.parse(request.params).id);
    if (!detail) throw new AppError('NOT_FOUND', msg('documents.notFound'), 404);
    return detail;
  });

  app.get('/documents/:id/xml', { schema: { params: idParams } }, async (request, reply) => {
    const { tenantId } = requireCustomer(request);
    const doc = await repo.getByIdWithCompany(tenantId, idParams.parse(request.params).id);
    if (!doc) throw new AppError('NOT_FOUND', msg('documents.notFound'), 404);
    if (!(await s.storage.exists(doc.storageKey))) {
      throw new AppError('NOT_FOUND', msg('documents.fileMissing'), 404);
    }
    const xml = await s.storage.get(doc.storageKey);
    return reply
      .header('content-type', 'application/xml; charset=utf-8')
      .header('content-disposition', `attachment; filename="${doc.chNfe ?? doc.id}.xml"`)
      .send(xml);
  });

  app.post('/documents/:id/ciencia', { schema: { params: idParams } }, async (request, reply) => {
    const { tenantId } = requireCustomer(request);
    const result = await s.ciencia.requestManual(tenantId, idParams.parse(request.params).id);
    if (result === 'NOT_APPLICABLE') {
      throw new AppError('VALIDATION_FAILED', msg('ciencia.notApplicable'), 422);
    }
    return reply.status(result === 'ENQUEUED' ? 202 : 200).send({ status: result });
  });
}
