import Fastify, { type FastifyInstance } from 'fastify';
import { registerErrorHandler } from './shared/http/errors.js';
import type { ModuleDeps } from './shared/module.js';
import { modules } from './modules/registry.js';

export interface BuildAppOptions {
  logger?: boolean;
}

/** Builds the HTTP application without listening, so tests can use `app.inject`. */
export async function buildApp(
  deps: ModuleDeps,
  options: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });
  registerErrorHandler(app);

  app.get('/api/health', async () => ({ status: 'ok' }));

  for (const mod of modules) {
    await app.register(async (scope) => mod.registerRoutes(scope, deps), {
      prefix: `/api/${mod.name}`,
    });
  }

  return app;
}
