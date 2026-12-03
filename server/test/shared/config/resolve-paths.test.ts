import { describe, expect, it } from 'vitest';
import { resolveRootPaths } from '../../../src/shared/config/resolve-paths.js';
import { testConfig } from '../../support/config.js';

describe('resolveRootPaths', () => {
  it('resolves relative storage and CA paths against the repository root and keeps absolute ones', () => {
    const c = resolveRootPaths(
      testConfig({ xmlStorageDir: './server/storage/xml', icpBrasilCaPath: '/etc/ca.pem' }),
      '/srv/gestorxml',
    );
    expect(c.xmlStorageDir).toBe('/srv/gestorxml/server/storage/xml');
    expect(c.icpBrasilCaPath).toBe('/etc/ca.pem');
    expect(c.port).toBe(testConfig().port);
  });
});
