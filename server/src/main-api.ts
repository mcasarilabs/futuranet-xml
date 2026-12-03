import './shared/config/load-env.js';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import { buildApp } from './app.js';
import { systemClock } from './shared/clock.js';
import { loadConfig } from './shared/config/env.js';
import { resolveRootPaths } from './shared/config/resolve-paths.js';
import { createDb } from './shared/db/client.js';
import { EventBus } from './shared/events/event-bus.js';

const config = resolveRootPaths(loadConfig(process.env));
const handle = createDb(config.databaseUrl);
const logger = pino({ name: 'api' });
const app = await buildApp(
  {
    db: handle.db,
    config,
    clock: systemClock,
    eventBus: new EventBus((err) => logger.error({ err }, 'event handler failed')),
    logger,
  },
  {
    logger: true,
    webDistDir: fileURLToPath(new URL('../../web/dist', import.meta.url)),
  },
);

const shutdown = async (): Promise<void> => {
  await app.close();
  await handle.close();
};
process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());

await app.listen({ port: config.port, host: '0.0.0.0' });
