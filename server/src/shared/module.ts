import type { FastifyInstance } from 'fastify';

/** A background job executed by the worker loop on every tick (see design §6.8). */
export interface JobDefinition {
  name: string;
  run(): Promise<void>;
}

/** The only public contract between a module and the platform kernel (design §3.4). */
export interface ModuleDefinition {
  /** kebab-case, e.g. "xml-manager"; routes are mounted under /api/<name>. */
  name: string;
  registerRoutes(app: FastifyInstance): Promise<void>;
  jobs: JobDefinition[];
}
