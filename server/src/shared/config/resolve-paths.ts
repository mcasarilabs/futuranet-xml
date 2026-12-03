import { dirname, resolve } from 'node:path';
import type { AppConfig } from './env.js';
import { ROOT_ENV_PATH } from './load-env.js';

/**
 * Relative storage/CA paths in `.env` are relative to the repository root, but the
 * entrypoints run with cwd `server/`. Absolute values are kept.
 */
export function resolveRootPaths(config: AppConfig, rootDir = dirname(ROOT_ENV_PATH)): AppConfig {
  return {
    ...config,
    xmlStorageDir: resolve(rootDir, config.xmlStorageDir),
    icpBrasilCaPath: resolve(rootDir, config.icpBrasilCaPath),
  };
}
