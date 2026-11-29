import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

/** Loads the repository-root `.env` (if present). Existing process env vars win. */
export const ROOT_ENV_PATH = fileURLToPath(new URL('../../../../.env', import.meta.url));
dotenv.config({ path: ROOT_ENV_PATH, quiet: true });
