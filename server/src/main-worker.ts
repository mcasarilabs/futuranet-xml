import './shared/config/load-env.js';
import pino from 'pino';
import { modules } from './modules/registry.js';

const logger = pino({ name: 'worker' });
const tickMs = Number(process.env.WORKER_TICK_MS ?? 5000);

// Placeholder loop: the real scheduler (claims, leases, Clock) is built in Milestone 2.
async function tick(): Promise<void> {
  for (const mod of modules) {
    for (const job of mod.jobs) {
      try {
        await job.run();
      } catch (error) {
        logger.error({ err: error, job: job.name }, 'job failed');
      }
    }
  }
}

logger.info({ tickMs }, 'worker started');
setInterval(() => {
  void tick();
}, tickMs);
