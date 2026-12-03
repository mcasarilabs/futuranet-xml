import { parseEncryptionKey } from '../crypto/secret-box.js';

export interface AppConfig {
  databaseUrl: string;
  testDatabaseUrl: string;
  port: number;
  /** 32 bytes decoded from APP_ENCRYPTION_KEY (base64). */
  encryptionKey: Buffer;
  xmlStorageDir: string;
  icpBrasilCaPath: string;
  workerTickMs: number;
  lockMinutes: number;
  windowMinutes: number;
  pointQuotaPerHour: number;
  recoveryQuotaPerHour: number;
  maxGapEnqueue: number;
  sessionIdleHours: number;
  nodeEnv: 'development' | 'test' | 'production';
  companyRegistryProvider: 'brasilapi' | 'serpro';
  sefazUrls: { distProd: string; distHom: string; eventProd: string; eventHom: string };
}

/** Thrown by loadConfig; the message lists every invalid key. */
export class ConfigError extends Error {
  override name = 'ConfigError';

  constructor(
    readonly invalidKeys: string[],
    message: string,
  ) {
    super(message);
  }
}

const NT_RULE = 'NT 2014.002 item 3.11.4';

/**
 * Reads and validates the environment. Anti-abuse limits can only be made stricter than the
 * SEFAZ rules (CLAUDE.md §4.8): lock/window >= 65 min, point quota <= 18/h.
 * Empty strings count as unset. Every invalid key is collected before throwing.
 */
export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const invalidKeys: string[] = [];
  const issues: string[] = [];

  const fail = (key: string, reason: string): void => {
    invalidKeys.push(key);
    issues.push(`${key}: ${reason}`);
  };
  const raw = (key: string): string | undefined => {
    const value = env[key];
    return value === undefined || value === '' ? undefined : value;
  };
  const readString = (key: string, fallback: string): string => raw(key) ?? fallback;
  const readInt = (
    key: string,
    fallback: number,
    min: number,
    max: number,
    rule?: string,
  ): number => {
    const value = raw(key);
    if (value === undefined) return fallback;
    const suffix = rule ? ` (${rule})` : '';
    if (!/^\d+$/.test(value)) {
      fail(key, 'must be an integer');
      return fallback;
    }
    const n = Number(value);
    if (n < min || n > max) {
      const bounds = max === Number.POSITIVE_INFINITY ? `>= ${min}` : `between ${min} and ${max}`;
      fail(key, `must be ${bounds}${suffix}`);
      return fallback;
    }
    return n;
  };
  const readUrl = (key: string, fallback: string): string => {
    const value = raw(key) ?? fallback;
    if (!value.startsWith('https://')) {
      fail(key, 'must start with https://');
      return fallback;
    }
    return value;
  };

  const databaseUrl = readString(
    'DATABASE_URL',
    'postgres://postgres:postgres@localhost:54329/gestorxml',
  );
  const testDatabaseUrl = readString(
    'TEST_DATABASE_URL',
    'postgres://postgres:postgres@localhost:54329/gestorxml_test',
  );
  const port = readInt('PORT', 3000, 1, 65535);

  let encryptionKey: Buffer = Buffer.alloc(32);
  const keyValue = raw('APP_ENCRYPTION_KEY');
  if (keyValue === undefined) {
    fail('APP_ENCRYPTION_KEY', 'is required (32 bytes encoded as base64)');
  } else {
    try {
      encryptionKey = parseEncryptionKey(keyValue);
    } catch {
      fail('APP_ENCRYPTION_KEY', 'must be 32 bytes encoded as base64');
    }
  }

  const xmlStorageDir = readString('XML_STORAGE_DIR', './server/storage/xml');
  const icpBrasilCaPath = readString(
    'ICP_BRASIL_CA_PATH',
    './server/certs/icp-brasil/ca-bundle.pem',
  );
  const workerTickMs = readInt('WORKER_TICK_MS', 5000, 1000, Number.POSITIVE_INFINITY);
  const lockMinutes = readInt('LOCK_MINUTES', 65, 65, Number.POSITIVE_INFINITY, NT_RULE);
  const windowMinutes = readInt('WINDOW_MINUTES', 65, 65, Number.POSITIVE_INFINITY, NT_RULE);

  const invalidBefore = invalidKeys.length;
  const pointQuotaPerHour = readInt('POINT_QUOTA_PER_HOUR', 18, 4, 18, NT_RULE);
  const pointIsValid = invalidKeys.length === invalidBefore;
  // If the point quota is invalid, validate the recovery quota against the maximum (18).
  const pointForRecovery = pointIsValid ? pointQuotaPerHour : 18;
  const recoveryMax = pointForRecovery - 3;
  const recoveryQuotaPerHour = readInt(
    'RECOVERY_QUOTA_PER_HOUR',
    Math.min(15, recoveryMax),
    1,
    recoveryMax,
    'leaves 3 point queries per hour for manual lookups',
  );

  const maxGapEnqueue = readInt('MAX_GAP_ENQUEUE', 5000, 1, Number.POSITIVE_INFINITY);
  const sessionIdleHours = readInt('SESSION_IDLE_HOURS', 12, 1, 168);

  let companyRegistryProvider: 'brasilapi' | 'serpro' = 'brasilapi';
  const providerValue = raw('COMPANY_REGISTRY_PROVIDER');
  if (providerValue === 'brasilapi' || providerValue === 'serpro') {
    companyRegistryProvider = providerValue;
  } else if (providerValue !== undefined) {
    fail('COMPANY_REGISTRY_PROVIDER', 'must be "brasilapi" or "serpro"');
  }

  const sefazUrls = {
    distProd: readUrl(
      'SEFAZ_DIST_URL_PROD',
      'https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
    ),
    distHom: readUrl(
      'SEFAZ_DIST_URL_HOM',
      'https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx',
    ),
    eventProd: readUrl(
      'SEFAZ_EVENT_URL_PROD',
      'https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx',
    ),
    eventHom: readUrl(
      'SEFAZ_EVENT_URL_HOM',
      'https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx',
    ),
  };

  let nodeEnv: AppConfig['nodeEnv'] = 'development';
  const nodeEnvValue = raw('NODE_ENV');
  if (nodeEnvValue === 'development' || nodeEnvValue === 'test' || nodeEnvValue === 'production') {
    nodeEnv = nodeEnvValue;
  } else if (nodeEnvValue !== undefined) {
    fail('NODE_ENV', 'must be "development", "test" or "production"');
  }

  if (invalidKeys.length > 0) {
    throw new ConfigError(invalidKeys, `Invalid configuration: ${issues.join('; ')}`);
  }

  return {
    databaseUrl,
    testDatabaseUrl,
    port,
    encryptionKey,
    xmlStorageDir,
    icpBrasilCaPath,
    workerTickMs,
    lockMinutes,
    windowMinutes,
    pointQuotaPerHour,
    recoveryQuotaPerHour,
    maxGapEnqueue,
    sessionIdleHours,
    nodeEnv,
    companyRegistryProvider,
    sefazUrls,
  };
}
