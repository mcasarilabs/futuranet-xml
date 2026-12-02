import { and, eq } from 'drizzle-orm';
import type { AppConfig } from '../config/env.js';
import { decryptSecret } from '../crypto/secret-box.js';
import type { Database } from '../db/client.js';
import { AppError } from '../http/errors.js';
import { msg } from '../i18n/messages.pt-BR.js';
import { extractPem } from './certificate-parser.js';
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
