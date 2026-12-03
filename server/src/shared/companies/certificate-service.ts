import { and, asc, count, eq } from 'drizzle-orm';
import type { AppConfig } from '../config/env.js';
import type { Clock } from '../clock.js';
import { decryptSecret, encryptSecret } from '../crypto/secret-box.js';
import type { Database } from '../db/client.js';
import { AppError } from '../http/errors.js';
import { msg } from '../i18n/messages.pt-BR.js';
import { assertCertificateValid, extractPem, parsePfx } from './certificate-parser.js';
import { certificates, companies } from './tables.js';

/**
 * Decrypted credentials of a company certificate. Structurally identical to the module's
 * `SefazCertificate & SigningKey`, so this service satisfies the module's CertificateVault
 * without shared/ importing the module. Never log any of these values.
 */
export interface CompanyCredentials {
  pfx: Buffer;
  passphrase: string;
  fingerprint: string;
  privateKeyPem: string;
  certificatePem: string;
}

export class CertificateService {
  /** Keyed by tenant + fingerprint so one tenant's material is never served to another. */
  private readonly cache = new Map<string, CompanyCredentials>();

  constructor(private readonly deps: { db: Database; config: AppConfig }) {}

  async forCompany(tenantId: string, companyId: string): Promise<CompanyCredentials> {
    const [row] = await this.deps.db
      .select({ certificate: certificates })
      .from(companies)
      .leftJoin(
        certificates,
        and(eq(companies.certificateId, certificates.id), eq(certificates.tenantId, tenantId)),
      )
      .where(and(eq(companies.id, companyId), eq(companies.tenantId, tenantId)));
    if (!row) throw new AppError('NOT_FOUND', msg('errors.notFound'), 404);
    const certificate = row.certificate;
    if (!certificate) {
      throw new AppError('INVALID_CERTIFICATE', msg('errors.certificate.missing'), 422);
    }

    const cacheKey = `${tenantId}:${certificate.fingerprintSha256}`;
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const key = this.deps.config.encryptionKey;
    const pfx = decryptSecret(certificate.pfxEncrypted, key);
    const passphrase = decryptSecret(certificate.passwordEncrypted, key).toString('utf8');
    const { privateKeyPem, certificatePem } = extractPem(pfx, passphrase);
    const credentials: CompanyCredentials = {
      pfx,
      passphrase,
      fingerprint: certificate.fingerprintSha256,
      privateKeyPem,
      certificatePem,
    };
    this.cache.set(cacheKey, credentials);
    return credentials;
  }
}

export interface CertificateView {
  id: string;
  holderType: 'PJ' | 'PF';
  cnpjBase: string | null;
  cpf: string | null;
  commonName: string;
  serialNumber: string;
  fingerprintSha256: string;
  validFrom: string;
  validTo: string;
  companiesCount: number;
  createdAt: string;
}

type CertificateRow = typeof certificates.$inferSelect;

const toCertificateView = (row: CertificateRow, companiesCount: number): CertificateView => ({
  id: row.id,
  holderType: row.holderType,
  cnpjBase: row.cnpjBase,
  cpf: row.cpf,
  commonName: row.commonName,
  serialNumber: row.serialNumber,
  fingerprintSha256: row.fingerprintSha256,
  validFrom: row.validFrom.toISOString(),
  validTo: row.validTo.toISOString(),
  companiesCount,
  createdAt: row.createdAt.toISOString(),
});

const isUniqueViolation = (error: unknown): boolean => {
  const e = error as { code?: string; cause?: { code?: string } };
  return e.code === '23505' || e.cause?.code === '23505';
};

export class CertificateAdminService {
  constructor(private readonly deps: { db: Database; clock: Clock; config: AppConfig }) {}

  async upload(
    tenantId: string,
    input: { pfx: Buffer; password: string },
  ): Promise<CertificateView> {
    const { db, clock, config } = this.deps;
    const parsed = parsePfx(input.pfx, input.password);
    assertCertificateValid(parsed, clock.now());
    try {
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
          pfxEncrypted: encryptSecret(input.pfx, config.encryptionKey),
          passwordEncrypted: encryptSecret(
            Buffer.from(input.password, 'utf8'),
            config.encryptionKey,
          ),
          keyVersion: 1,
        })
        .returning();
      return toCertificateView(row!, 0);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('CONFLICT', msg('certificates.duplicate'), 409);
      }
      throw error;
    }
  }

  async list(tenantId: string): Promise<CertificateView[]> {
    const rows = await this.deps.db
      .select({ cert: certificates, n: count(companies.id) })
      .from(certificates)
      .leftJoin(companies, eq(companies.certificateId, certificates.id))
      .where(eq(certificates.tenantId, tenantId))
      .groupBy(certificates.id)
      .orderBy(asc(certificates.validTo));
    return rows.map((r) => toCertificateView(r.cert, r.n));
  }

  async remove(tenantId: string, id: string): Promise<void> {
    const { db } = this.deps;
    const [row] = await db
      .select({ cert: certificates, n: count(companies.id) })
      .from(certificates)
      .leftJoin(companies, eq(companies.certificateId, certificates.id))
      .where(and(eq(certificates.tenantId, tenantId), eq(certificates.id, id)))
      .groupBy(certificates.id);
    if (!row) throw new AppError('NOT_FOUND', msg('certificates.notFound'), 404);
    if (row.n > 0) throw new AppError('CONFLICT', msg('certificates.inUse'), 409);
    await db
      .delete(certificates)
      .where(and(eq(certificates.tenantId, tenantId), eq(certificates.id, id)));
  }
}
