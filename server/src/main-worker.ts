import './shared/config/load-env.js';
import os from 'node:os';
import pino from 'pino';
import { modules } from './modules/registry.js';
import { systemClock } from './shared/clock.js';
import { loadConfig } from './shared/config/env.js';
import { resolveRootPaths } from './shared/config/resolve-paths.js';
import { createDb } from './shared/db/client.js';
import { EventBus } from './shared/events/event-bus.js';
import type { ModuleDeps } from './shared/module.js';
import { startWorker } from './worker-loop.js';

const config = resolveRootPaths(loadConfig(process.env));
const handle = createDb(config.databaseUrl);
const logger = pino({ name: 'worker' });
const deps: ModuleDeps = {
  db: handle.db,
  config,
  clock: systemClock,
  eventBus: new EventBus((err) => logger.error({ err }, 'event handler failed')),
  logger,
};
const workerId = `worker-${os.hostname()}-${process.pid}`;

logger.info({ tickMs: config.workerTickMs, workerId }, 'worker started');
const worker = startWorker(modules, deps, workerId);

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'worker stopping');
  await worker.stop();
  await handle.close();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
