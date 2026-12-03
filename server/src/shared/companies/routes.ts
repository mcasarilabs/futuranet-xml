import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAdmin, requireCustomer } from '../auth/auth-plugin.js';
import type { ModuleDeps } from '../module.js';
import type { CompanyRegistryProvider } from './cnpj-registry.js';
import { CertificateAdminService } from './certificate-service.js';
import { CompanyService } from './company-service.js';
import { AppError } from '../http/errors.js';
import { msg } from '../i18n/messages.pt-BR.js';

const optStr = z.string().nullable().optional();
const optBool = z.boolean().nullable().optional();

const editable = {
  legalName: z.string().trim().min(1),
  uf: z.string(),
  certificateId: z.uuid(),
  tradeName: optStr,
  initialUltNsu: z.number().int().optional(),
  stateRegistration: optStr,
  registrationStatus: optStr,
  registrationStatusDate: optStr,
  openedAt: optStr,
  legalNature: optStr,
  companySize: optStr,
  shareCapital: optStr,
  simplesOptant: optBool,
  meiOptant: optBool,
  isHeadOffice: z.boolean().optional(),
  mainCnae: optStr,
  addressLine: optStr,
  city: optStr,
  zipCode: optStr,
  phone: optStr,
  email: optStr,
};

const createBody = z.object({
  ...editable,
  cnpj: z.string(),
  environment: z.union([z.literal(1), z.literal(2)]),
});
const patchBody = z.object(editable).partial().extend({ active: z.boolean().optional() });
const lookupBody = z.object({ cnpj: z.string() });
const idParams = z.object({ id: z.uuid() });

export async function registerCompanyRoutes(
  app: FastifyInstance,
  deps: ModuleDeps,
  registry: CompanyRegistryProvider,
): Promise<void> {
  const service = new CompanyService({
    db: deps.db,
    clock: deps.clock,
    eventBus: deps.eventBus,
    registry,
  });

  app.get('/', async (request) => {
    const { tenantId } = requireCustomer(request);
    return { items: await service.list(tenantId) };
  });

  app.post('/', { schema: { body: createBody } }, async (request, reply) => {
    const { tenantId } = requireAdmin(request);
    const view = await service.create(tenantId, createBody.parse(request.body) as never);
    return reply.code(201).send(view);
  });

  app.post('/lookup', { schema: { body: lookupBody } }, async (request) => {
    const { tenantId } = requireAdmin(request);
    return service.lookupRegistry(tenantId, lookupBody.parse(request.body).cnpj);
  });

  app.get('/:id', { schema: { params: idParams } }, async (request) => {
    const { tenantId } = requireCustomer(request);
    return service.get(tenantId, idParams.parse(request.params).id);
  });

  app.patch('/:id', { schema: { params: idParams, body: patchBody } }, async (request) => {
    const { tenantId } = requireAdmin(request);
    return service.update(
      tenantId,
      idParams.parse(request.params).id,
      patchBody.parse(request.body) as never,
    );
  });

  app.post('/:id/refresh-registry', { schema: { params: idParams } }, async (request) => {
    const { tenantId } = requireAdmin(request);
    return service.refreshRegistry(tenantId, idParams.parse(request.params).id);
  });
}

export async function registerCertificateRoutes(
  app: FastifyInstance,
  deps: ModuleDeps,
): Promise<void> {
  const service = new CertificateAdminService({
    db: deps.db,
    clock: deps.clock,
    config: deps.config,
  });

  app.get('/', async (request) => {
    const { tenantId } = requireCustomer(request);
    return { items: await service.list(tenantId) };
  });

  app.post('/', async (request, reply) => {
    const { tenantId } = requireAdmin(request);
    let pfx: Buffer | null = null;
    let password = '';
    for await (const part of request.parts()) {
      if (part.type === 'file') {
        const content = await part.toBuffer();
        if (part.fieldname === 'file') pfx = content;
      } else if (part.fieldname === 'password') {
        password = String(part.value ?? '');
      }
    }
    if (!pfx || pfx.length === 0 || password === '') {
      throw new AppError('VALIDATION_FAILED', msg('certificates.uploadMissing'), 400);
    }
    return reply.code(201).send(await service.upload(tenantId, { pfx, password }));
  });

  app.delete('/:id', { schema: { params: idParams } }, async (request, reply) => {
    const { tenantId } = requireAdmin(request);
    await service.remove(tenantId, idParams.parse(request.params).id);
    return reply.code(204).send();
  });
}
