import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import type {
  QueryType,
  RequestOrigin,
} from '../../src/modules/xml-manager/domain/document-types.js';
import type { XmlStorage } from '../../src/modules/xml-manager/infra/xml-storage.js';
import {
  xmDocuments,
  xmManifestations,
  xmRecoveryQueue,
  xmSefazRequests,
  xmSyncState,
} from '../../src/modules/xml-manager/infra/tables.js';
import { parsePfx } from '../../src/shared/companies/certificate-parser.js';
import { certificates, companies } from '../../src/shared/companies/tables.js';
import { encryptSecret } from '../../src/shared/crypto/secret-box.js';
import type { Database } from '../../src/shared/db/client.js';
import { tenantSettings } from '../../src/shared/db/tables/tenant-settings.js';
import { tenants } from '../../src/shared/db/tables/tenants.js';
import { TEST_ENCRYPTION_KEY } from './db.js';
import { TEST_CNPJ, TEST_PFX, TEST_PFX_PASSWORD } from './test-certificate.js';

export interface TenantCompanyRef {
  tenantId: string;
  companyId: string;
}

/** A tenant plus its tenant_settings row. */
export async function createTenant(
  db: Database,
  o: { name?: string; manualCiencia?: boolean } = {},
): Promise<{ id: string }> {
  const [row] = await db
    .insert(tenants)
    .values({ name: o.name ?? 'Tenant Teste' })
    .returning({ id: tenants.id });
  const id = row!.id;
  await db.insert(tenantSettings).values({ tenantId: id, manualCiencia: o.manualCiencia ?? false });
  return { id };
}

/**
 * The test A1 certificate, encrypted with the test key. Idempotent per tenant (unique
 * tenant + fingerprint): a second call returns the existing row.
 */
export async function createCertificate(
  db: Database,
  tenantId: string,
  o?: Partial<typeof certificates.$inferInsert>,
): Promise<{ id: string; fingerprint: string }> {
  const parsed = parsePfx(TEST_PFX, TEST_PFX_PASSWORD);
  const [existing] = await db
    .select({ id: certificates.id })
    .from(certificates)
    .where(
      and(
        eq(certificates.tenantId, tenantId),
        eq(certificates.fingerprintSha256, parsed.fingerprintSha256),
      ),
    );
  if (existing && !o) return { id: existing.id, fingerprint: parsed.fingerprintSha256 };
  const [row] = await db
    .insert(certificates)
    .values({
      tenantId,
      holderType: parsed.holderType,
      cnpjBase: parsed.cnpjBase,
      cpf: parsed.cpf,
      commonName: parsed.commonName,
      serialNumber: parsed.serialNumber,
      fingerprintSha256: parsed.fingerprintSha256,
      validFrom: parsed.validFrom,
      validTo: parsed.validTo,
      pfxEncrypted: encryptSecret(TEST_PFX, TEST_ENCRYPTION_KEY),
      passwordEncrypted: encryptSecret(Buffer.from(TEST_PFX_PASSWORD, 'utf8'), TEST_ENCRYPTION_KEY),
      keyVersion: 1,
      ...(o && !o.fingerprintSha256 ? { fingerprintSha256: randomBytes(32).toString('hex') } : {}),
      ...o,
    })
    .returning({ id: certificates.id, fingerprint: certificates.fingerprintSha256 });
  return { id: row!.id, fingerprint: row!.fingerprint };
}

/**
 * A company with test defaults. Creates the test certificate unless `certificateId` is given
 * (pass `certificateId: null` to create none).
 */
export async function createCompany(
  db: Database,
  tenantId: string,
  o: Partial<typeof companies.$inferInsert> = {},
): Promise<{ id: string; tenantId: string; cnpj: string; certificateId: string | null }> {
  const certificateId =
    'certificateId' in o ? (o.certificateId ?? null) : (await createCertificate(db, tenantId)).id;
  const [row] = await db
    .insert(companies)
    .values({
      cnpj: TEST_CNPJ,
      legalName: 'Empresa Teste Ltda',
      uf: 'SP',
      environment: 2,
      initialUltNsu: 0,
      active: true,
      ...o,
      tenantId,
      certificateId,
    })
    .returning({ id: companies.id, cnpj: companies.cnpj, certificateId: companies.certificateId });
  return { id: row!.id, tenantId, cnpj: row!.cnpj, certificateId: row!.certificateId };
}

export async function createSyncState(
  db: Database,
  company: { id: string; tenantId: string },
  o: Partial<typeof xmSyncState.$inferInsert> = {},
): Promise<void> {
  await db.insert(xmSyncState).values({
    status: 'ACTIVE',
    localUltNsu: 0,
    backoffAttempts: 0,
    ...o,
    companyId: company.id,
    tenantId: company.tenantId,
  });
}

/** tenant → certificate → company → sync state in one call. */
export async function createSyncedCompany(
  db: Database,
  o: {
    tenant?: { manualCiencia?: boolean };
    company?: Partial<typeof companies.$inferInsert>;
    state?: Partial<typeof xmSyncState.$inferInsert>;
  } = {},
): Promise<{
  tenantId: string;
  companyId: string;
  cnpj: string;
  certificateFingerprint: string;
}> {
  const tenant = await createTenant(db, o.tenant);
  const cert = await createCertificate(db, tenant.id);
  const company = await createCompany(db, tenant.id, { certificateId: cert.id, ...o.company });
  await createSyncState(db, company, o.state);
  return {
    tenantId: tenant.id,
    companyId: company.id,
    cnpj: company.cnpj,
    certificateFingerprint: cert.fingerprint,
  };
}

export async function createSefazRequest(
  db: Database,
  ctx: TenantCompanyRef,
  o: Partial<typeof xmSefazRequests.$inferInsert> = {},
): Promise<string> {
  const [row] = await db
    .insert(xmSefazRequests)
    .values({
      service: 'DIST_DFE',
      queryType: 'CONS_NSU',
      origin: 'RECOVERY',
      status: 'COMPLETED',
      startedAt: new Date('2026-11-27T11:30:00.000Z'),
      ...o,
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
    })
    .returning({ id: xmSefazRequests.id });
  return row!.id;
}

export async function createDocument(
  db: Database,
  ctx: TenantCompanyRef,
  o: Partial<typeof xmDocuments.$inferInsert> = {},
): Promise<string> {
  const [row] = await db
    .insert(xmDocuments)
    .values({
      schema: 'resNFe_v1.01.xsd',
      docType: 'RES_NFE',
      source: 'DIST_NSU',
      storageKey: `test/${randomUUID()}.xml`,
      sha256: randomBytes(32).toString('hex'),
      sizeBytes: 1,
      ...o,
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
    })
    .returning({ id: xmDocuments.id });
  return row!.id;
}

/** Stores `xml` in `storage` and creates a document row pointing at it. */
export async function createStoredDocument(
  db: Database,
  ctx: TenantCompanyRef,
  o: Partial<typeof xmDocuments.$inferInsert>,
  storage: XmlStorage,
  xml: string,
): Promise<{ id: string; storageKey: string }> {
  const storageKey = o.storageKey ?? `test/${randomUUID()}.xml`;
  await storage.put(storageKey, xml);
  const id = await createDocument(db, ctx, {
    ...o,
    storageKey,
    sizeBytes: Buffer.byteLength(xml),
    sha256: createHash('sha256')
      .update(xml + randomUUID())
      .digest('hex'),
  });
  return { id, storageKey };
}

/** A ciência (210210) manifestation row; returns its id. */
export async function createManifestation(
  db: Database,
  ctx: TenantCompanyRef,
  o: {
    chNfe: string;
    status?: 'PENDING' | 'SENT' | 'REGISTERED' | 'DUPLICATE' | 'REJECTED' | 'FAILED';
  },
): Promise<string> {
  const [row] = await db
    .insert(xmManifestations)
    .values({
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
      chNfe: o.chNfe,
      tpEvento: '210210',
      nSeqEvento: 1,
      status: o.status ?? 'PENDING',
      nextAttemptAt: new Date('2026-11-27T12:00:00Z'),
    })
    .returning({ id: xmManifestations.id });
  return row!.id;
}

const ORIGIN_BY_QUERY: Record<QueryType, RequestOrigin> = {
  DIST_NSU: 'SCHEDULER',
  CONS_NSU: 'RECOVERY',
  CONS_CH_NFE: 'MANUAL',
  EVENT_CIENCIA: 'CIENCIA',
};

/** A request-log row with sensible defaults per query type (wraps createSefazRequest). */
export async function createLoggedRequest(
  db: Database,
  ctx: TenantCompanyRef,
  o: {
    queryType: QueryType;
    startedAt: Date;
    status?: 'IN_FLIGHT' | 'COMPLETED' | 'TRANSPORT_ERROR';
    cStat?: string | null;
    xMotivo?: string | null;
    finishedAt?: Date | null;
    origin?: RequestOrigin;
  },
): Promise<string> {
  const status = o.status ?? 'COMPLETED';
  return createSefazRequest(db, ctx, {
    queryType: o.queryType,
    startedAt: o.startedAt,
    status,
    origin: o.origin ?? ORIGIN_BY_QUERY[o.queryType],
    service: o.queryType === 'EVENT_CIENCIA' ? 'RECEPCAO_EVENTO' : 'DIST_DFE',
    cStat: o.cStat !== undefined ? o.cStat : status === 'COMPLETED' ? '138' : null,
    xMotivo: o.xMotivo ?? null,
    finishedAt:
      o.finishedAt !== undefined
        ? o.finishedAt
        : status === 'IN_FLIGHT'
          ? null
          : new Date(o.startedAt.getTime() + 1000),
  });
}

export async function createRecoveryItem(
  db: Database,
  ctx: TenantCompanyRef,
  o: { nsu: number } & Partial<typeof xmRecoveryQueue.$inferInsert>,
): Promise<string> {
  const [row] = await db
    .insert(xmRecoveryQueue)
    .values({
      status: 'PENDING',
      nextAttemptAt: new Date('2026-11-27T12:00:00.000Z'),
      ...o,
      tenantId: ctx.tenantId,
      companyId: ctx.companyId,
    })
    .returning({ id: xmRecoveryQueue.id });
  return row!.id;
}
