// server/test/shared/config/env.test.ts
import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../../src/shared/config/env.js';
import { TEST_ENCRYPTION_KEY_B64, testConfig } from '../../support/config.js';

const BASE = { APP_ENCRYPTION_KEY: TEST_ENCRYPTION_KEY_B64 };

function configErrorOf(fn: () => unknown): ConfigError {
  try {
    fn();
  } catch (err) {
    if (err instanceof ConfigError) return err;
    throw err;
  }
  throw new Error('expected ConfigError');
}

describe('loadConfig', () => {
  it('applies every default', () => {
    expect(loadConfig(BASE)).toEqual({
      databaseUrl: 'postgres://postgres:postgres@localhost:54329/gestorxml',
      testDatabaseUrl: 'postgres://postgres:postgres@localhost:54329/gestorxml_test',
      port: 3000,
      encryptionKey: Buffer.alloc(32, 7),
      xmlStorageDir: './server/storage/xml',
      icpBrasilCaPath: './server/certs/icp-brasil/ca-bundle.pem',
      workerTickMs: 5000,
      lockMinutes: 65,
      windowMinutes: 65,
      pointQuotaPerHour: 18,
      recoveryQuotaPerHour: 15,
      maxGapEnqueue: 5000,
      sessionIdleHours: 12,
      nodeEnv: 'development',
      companyRegistryProvider: 'brasilapi',
      sefazUrls: {
        distProd: 'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
        distHom: 'https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
        eventProd: 'https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx',
        eventHom: 'https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx',
      },
    });
  });

  it('accepts stricter values', () => {
    const c = loadConfig({
      ...BASE,
      LOCK_MINUTES: '90',
      WINDOW_MINUTES: '120',
      POINT_QUOTA_PER_HOUR: '12',
      RECOVERY_QUOTA_PER_HOUR: '9',
      PORT: '8080',
      COMPANY_REGISTRY_PROVIDER: 'serpro',
      SEFAZ_DIST_URL_HOM: 'https://example.test/dist',
    });
    expect(c.lockMinutes).toBe(90);
    expect(c.windowMinutes).toBe(120);
    expect(c.pointQuotaPerHour).toBe(12);
    expect(c.recoveryQuotaPerHour).toBe(9);
    expect(c.port).toBe(8080);
    expect(c.companyRegistryProvider).toBe('serpro');
    expect(c.sefazUrls.distHom).toBe('https://example.test/dist');
  });

  it('defaults the recovery quota to point quota - 3 when that is below 15', () => {
    expect(loadConfig({ ...BASE, POINT_QUOTA_PER_HOUR: '10' }).recoveryQuotaPerHour).toBe(7);
  });

  it('accepts recovery 12 with point quota 15', () => {
    expect(
      loadConfig({ ...BASE, POINT_QUOTA_PER_HOUR: '15', RECOVERY_QUOTA_PER_HOUR: '12' })
        .recoveryQuotaPerHour,
    ).toBe(12);
  });

  it.each<[Record<string, string>, string]>([
    [{ LOCK_MINUTES: '64' }, 'LOCK_MINUTES'],
    [{ WINDOW_MINUTES: '64' }, 'WINDOW_MINUTES'],
    [{ POINT_QUOTA_PER_HOUR: '19' }, 'POINT_QUOTA_PER_HOUR'],
    [{ RECOVERY_QUOTA_PER_HOUR: '16' }, 'RECOVERY_QUOTA_PER_HOUR'],
    [{ POINT_QUOTA_PER_HOUR: '15', RECOVERY_QUOTA_PER_HOUR: '13' }, 'RECOVERY_QUOTA_PER_HOUR'],
    [{ RECOVERY_QUOTA_PER_HOUR: '0' }, 'RECOVERY_QUOTA_PER_HOUR'],
    [{ LOCK_MINUTES: 'abc' }, 'LOCK_MINUTES'],
    [{ LOCK_MINUTES: '65.5' }, 'LOCK_MINUTES'],
    [{ APP_ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') }, 'APP_ENCRYPTION_KEY'],
    [{ SEFAZ_DIST_URL_PROD: 'http://insecure.test' }, 'SEFAZ_DIST_URL_PROD'],
    [{ COMPANY_REGISTRY_PROVIDER: 'receita' }, 'COMPANY_REGISTRY_PROVIDER'],
    [{ MAX_GAP_ENQUEUE: '0' }, 'MAX_GAP_ENQUEUE'],
  ])('rejects %j (invalid key %s)', (override, key) => {
    const err = configErrorOf(() => loadConfig({ ...BASE, ...override }));
    expect(err.invalidKeys).toContain(key);
    expect(err.message).toContain(key);
  });

  it.each([{}, { APP_ENCRYPTION_KEY: '' }])('requires APP_ENCRYPTION_KEY (%j)', (env) => {
    expect(configErrorOf(() => loadConfig(env)).invalidKeys).toEqual(['APP_ENCRYPTION_KEY']);
  });

  it('lists every invalid key in one error', () => {
    const err = configErrorOf(() =>
      loadConfig({ ...BASE, LOCK_MINUTES: '64', POINT_QUOTA_PER_HOUR: '19' }),
    );
    expect(err.invalidKeys).toEqual(['LOCK_MINUTES', 'POINT_QUOTA_PER_HOUR']);
  });
});

describe('testConfig', () => {
  it('returns defaults with overrides applied', () => {
    const c = testConfig({ maxGapEnqueue: 10 });
    expect(c.maxGapEnqueue).toBe(10);
    expect(c.lockMinutes).toBe(65);
  });
});
