import './shared/config/load-env.js';
import pino from 'pino';
import { buildApp } from './app.js';
import { systemClock } from './shared/clock.js';
import { loadConfig } from './shared/config/env.js';
import { createDb } from './shared/db/client.js';
import { EventBus } from './shared/events/event-bus.js';

const config = loadConfig(process.env);
const handle = createDb(config.databaseUrl);
const app = await buildApp(
  {
    db: handle.db,
    config,
    clock: systemClock,
    eventBus: new EventBus(),
    logger: pino({ name: 'api' }),
  },
  { logger: true },
);
await app.listen({ port: config.port, host: '0.0.0.0' });
