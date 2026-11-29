import Fastify, { type FastifyInstance } from 'fastify';
import { modules } from './modules/registry.js';

export interface BuildAppOptions {
  logger?: boolean;
}

/** Builds the HTTP application without listening, so tests can use `app.inject`. */
export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });

  app.get('/api/health', async () => ({ status: 'ok' }));

  for (const mod of modules) {
    await app.register(async (scope) => mod.registerRoutes(scope), { prefix: `/api/${mod.name}` });
  }

  return app;
}
