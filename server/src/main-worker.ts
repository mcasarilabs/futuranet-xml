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
  eventBus: new EventBus(),
  logger,
};
const workerId = `worker-${os.hostname()}-${process.pid}`;

// Placeholder loop: the real scheduler (claims, leases) is wired in M2-T39.
async function tick(): Promise<void> {
  for (const mod of modules) {
    for (const job of mod.jobs) {
      try {
        await job.run(deps, workerId);
      } catch (error) {
        logger.error({ err: error, job: job.name }, 'job failed');
      }
    }
  }
}

logger.info({ tickMs: config.workerTickMs, workerId }, 'worker started');
setInterval(() => {
  void tick();
}, config.workerTickMs);
