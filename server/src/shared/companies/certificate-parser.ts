import forge from 'node-forge';
import { formatDateTimePt, msg } from '../i18n/messages.pt-BR.js';
import { AppError } from '../http/errors.js';

const { asn1, pki, pkcs12 } = forge;

const SHROUDED_KEY_BAG = pki.oids.pkcs8ShroudedKeyBag as string;
const KEY_BAG = pki.oids.keyBag as string;
const CERT_BAG = pki.oids.certBag as string;

/** ICP-Brasil OIDs inside subjectAltName otherName. */
const OID_PJ_CNPJ = '2.16.76.1.3.3';
const OID_PF_CPF = '2.16.76.1.3.1';

export interface ParsedCertificate {
  holderType: 'PJ' | 'PF';
  cnpj: string | null;
  cnpjBase: string | null;
  cpf: string | null;
  commonName: string;
  /** Lowercase hex. */
  serialNumber: string;
  /** Lowercase hex SHA-256 of the certificate DER. */
  fingerprintSha256: string;
  validFrom: Date;
  validTo: Date;
}

function invalid(key: 'unreadable' | 'noPrivateKey' | 'noHolderId'): AppError {
  const messageKey = `errors.certificate.${key}` as const;
  return new AppError('INVALID_CERTIFICATE', msg(messageKey), 422);
}

function openPkcs12(
  pfx: Buffer,
  password: string,
): { key: forge.pki.rsa.PrivateKey; cert: forge.pki.Certificate } {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    p12 = pkcs12.pkcs12FromAsn1(asn1.fromDer(pfx.toString('binary')), password);
  } catch {
    throw invalid('unreadable');
  }
  const keyBag =
    p12.getBags({ bagType: SHROUDED_KEY_BAG })[SHROUDED_KEY_BAG]?.[0] ??
    p12.getBags({ bagType: KEY_BAG })[KEY_BAG]?.[0];
  const key = keyBag?.key as forge.pki.rsa.PrivateKey | undefined;
  if (!key) throw invalid('noPrivateKey');
  // A PFX may also carry the CA chain: pick the certificate that matches the key.
  const cert = (p12.getBags({ bagType: CERT_BAG })[CERT_BAG] ?? [])
    .map((bag) => bag.cert)
    .find(
      (candidate) =>
        candidate !== undefined && (candidate.publicKey as forge.pki.rsa.PublicKey).n.equals(key.n),
    );
  if (!cert) throw invalid('unreadable');
  return { key, cert };
}

/** Reads the ICP-Brasil holder id (CNPJ or CPF) from subjectAltName otherName entries. */
function readHolderId(cert: forge.pki.Certificate): { cnpj: string | null; cpf: string | null } {
  const ext = cert.getExtension('subjectAltName') as { value?: string } | null;
  let cnpj: string | null = null;
  let cpf: string | null = null;
  if (ext?.value) {
    const seq = asn1.fromDer(ext.value);
    for (const child of seq.value as forge.asn1.Asn1[]) {
      if (child.tagClass !== asn1.Class.CONTEXT_SPECIFIC || child.type !== 0) continue;
      const parts = child.value as forge.asn1.Asn1[];
      const oid = asn1.derToOid(parts[0]?.value as string);
      const explicit = parts[1]?.value as forge.asn1.Asn1[] | undefined;
      const raw = explicit?.[0]?.value;
      if (typeof raw !== 'string') continue;
      const digits = raw.replace(/\D/g, '');
      if (oid === OID_PJ_CNPJ) cnpj = digits.slice(0, 14);
      else if (oid === OID_PF_CPF) cpf = digits.slice(8, 19);
    }
  }
  return { cnpj, cpf };
}

/** Opens an A1 PFX and returns its ICP-Brasil metadata. Throws AppError INVALID_CERTIFICATE (422). */
export function parsePfx(pfx: Buffer, password: string): ParsedCertificate {
  const { cert } = openPkcs12(pfx, password);
  const { cnpj, cpf } = readHolderId(cert);
  if (!cnpj && !cpf) throw invalid('noHolderId');
  const der = asn1.toDer(pki.certificateToAsn1(cert)).getBytes();
  return {
    holderType: cnpj ? 'PJ' : 'PF',
    cnpj: cnpj ?? null,
    cnpjBase: cnpj ? cnpj.slice(0, 8) : null,
    cpf: cnpj ? null : cpf,
    commonName: String(cert.subject.getField('CN')?.value ?? ''),
    serialNumber: cert.serialNumber.toLowerCase(),
    fingerprintSha256: forge.md.sha256.create().update(der).digest().toHex(),
    validFrom: cert.validity.notBefore,
    validTo: cert.validity.notAfter,
  };
}

/** PEM private key and the matching certificate (same errors as parsePfx). */
export function extractPem(
  pfx: Buffer,
  password: string,
): { privateKeyPem: string; certificatePem: string } {
  const { key, cert } = openPkcs12(pfx, password);
  return { privateKeyPem: pki.privateKeyToPem(key), certificatePem: pki.certificateToPem(cert) };
}

/** Throws AppError INVALID_CERTIFICATE when the certificate expired before `now`. */
export function assertCertificateValid(cert: ParsedCertificate, now: Date): void {
  if (now.getTime() > cert.validTo.getTime()) {
    throw new AppError(
      'INVALID_CERTIFICATE',
      msg('errors.certificate.expired', { validTo: formatDateTimePt(cert.validTo) }),
      422,
    );
  }
}
