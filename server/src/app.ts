import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { registerAuth } from './shared/auth/auth-plugin.js';
import { registerAuthRoutes } from './shared/auth/routes.js';
import { registerNotificationRoutes } from './shared/notifications/routes.js';
import {
  createRegistryProvider,
  type CompanyRegistryProvider,
} from './shared/companies/cnpj-registry.js';
import multipart from '@fastify/multipart';
import { registerCertificateRoutes, registerCompanyRoutes } from './shared/companies/routes.js';
import { registerSettingsRoutes } from './shared/settings/routes.js';
import { registerUserRoutes } from './shared/auth/users-routes.js';
import { registerErrorHandler } from './shared/http/errors.js';
import type { ModuleDefinition, ModuleDeps } from './shared/module.js';
import { modules as registeredModules } from './modules/registry.js';

export interface BuildAppOptions {
  logger?: boolean;
  modules?: readonly ModuleDefinition[];
  registryProvider?: CompanyRegistryProvider;
  onRoute?: (r: { method: string; url: string }) => void;
}

/** Builds the HTTP application without listening, so tests can use `app.inject`. */
export async function buildApp(
  deps: ModuleDeps,
  options: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });
  const onRoute = options.onRoute;
  if (onRoute) {
    app.addHook('onRoute', (route) => {
      for (const method of [route.method].flat()) onRoute({ method, url: route.url });
    });
  }
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  await registerAuth(app, deps);

  await app.register(async (scope) => registerAuthRoutes(scope, deps), { prefix: '/api/auth' });
  await app.register(async (scope) => registerUserRoutes(scope, deps), { prefix: '/api/users' });
  await app.register(async (scope) => registerNotificationRoutes(scope, deps), {
    prefix: '/api/notifications',
  });
  await app.register(async (scope) => registerSettingsRoutes(scope, deps), {
    prefix: '/api/settings',
  });
  const registry = options.registryProvider ?? createRegistryProvider(deps.config);
  await app.register(async (scope) => registerCompanyRoutes(scope, deps, registry), {
    prefix: '/api/companies',
  });

  await app.register(multipart, {
    limits: { fileSize: 200 * 1024 * 1024, files: 1, fields: 10 },
  });
  await app.register(async (scope) => registerCertificateRoutes(scope, deps), {
    prefix: '/api/certificates',
  });

  app.get('/api/health', async () => ({ status: 'ok' }));

  for (const mod of options.modules ?? registeredModules) {
    await app.register(async (scope) => mod.registerRoutes(scope, deps), {
      prefix: `/api/${mod.name}`,
    });
  }

  return app;
}
