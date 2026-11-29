import './shared/config/load-env.js';
import { buildApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
const app = await buildApp({ logger: true });
await app.listen({ port, host: '0.0.0.0' });
