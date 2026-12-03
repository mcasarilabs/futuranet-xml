import './shared/config/load-env.js';
import os from 'node:os';
import pino from 'pino';
import { modules } from './modules/registry.js';
import { systemClock } from './shared/clock.js';
import { loadConfig } from './shared/config/env.js';
import { createDb } from './shared/db/client.js';
import { EventBus } from './shared/events/event-bus.js';
import type { ModuleDeps } from './shared/module.js';

const config = loadConfig(process.env);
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

let stopping = false;
let timer: NodeJS.Timeout | undefined;
let running: Promise<void> = Promise.resolve();

// setTimeout chaining (never setInterval): ticks can never overlap.
async function loop(): Promise<void> {
  for (const mod of modules) {
    for (const job of mod.jobs) {
      try {
        await job.run(deps, workerId);
      } catch (err) {
        logger.error({ err, job: job.name }, 'job failed');
      }
    }
  }
  if (!stopping) timer = setTimeout(() => (running = loop()), config.workerTickMs);
}

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, 'worker stopping');
  stopping = true;
  if (timer) clearTimeout(timer);
  await running;
  await handle.close();
  process.exit(0);
}

logger.info({ tickMs: config.workerTickMs, workerId }, 'worker started');
running = loop();
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
