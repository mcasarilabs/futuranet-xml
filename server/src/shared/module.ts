import type { FastifyInstance } from 'fastify';
import type { Logger } from 'pino';
import type { AppConfig } from './config/env.js';
import type { Clock } from './clock.js';
import type { Database } from './db/client.js';
import type { EventBus } from './events/event-bus.js';

/** Everything a module needs from the platform kernel; injected, never imported globally. */
export interface ModuleDeps {
  db: Database;
  config: AppConfig;
  clock: Clock;
  eventBus: EventBus;
  logger: Logger;
}

/** A background job executed by the worker loop on every tick (design §6.8). */
export interface JobDefinition {
  name: string;
  run(deps: ModuleDeps, workerId: string): Promise<void>;
}

/** The only public contract between a module and the platform kernel (design §3.4). */
export interface ModuleDefinition {
  /** kebab-case, e.g. "xml-manager"; routes are mounted under /api/<name>. */
  name: string;
  registerRoutes(app: FastifyInstance, deps: ModuleDeps): Promise<void>;
  jobs: JobDefinition[];
}
