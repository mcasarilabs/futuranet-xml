import os from 'node:os';
import path from 'node:path';
import { testDatabaseUrl } from '../../src/shared/config/database-urls.js';
import { type AppConfig, loadConfig } from '../../src/shared/config/env.js';

export const TEST_ENCRYPTION_KEY_B64 = Buffer.alloc(32, 7).toString('base64');

/** The only testConfig in the repo: defaults, the test database and an OS-temp storage dir. */
export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    ...loadConfig({
      APP_ENCRYPTION_KEY: TEST_ENCRYPTION_KEY_B64,
      DATABASE_URL: testDatabaseUrl(),
      XML_STORAGE_DIR: path.join(os.tmpdir(), 'gestorxml-test-xml'),
    }),
    ...overrides,
  };
}
