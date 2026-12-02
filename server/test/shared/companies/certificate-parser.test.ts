import { X509Certificate, createPrivateKey } from 'node:crypto';
import forge from 'node-forge';
import { describe, expect, it } from 'vitest';
import { TEST_CNPJ, TEST_PFX, TEST_PFX_PASSWORD } from '../../support/test-certificate.js';
import {
  assertCertificateValid,
  extractPem,
  parsePfx,
} from '../../../src/shared/companies/certificate-parser.js';
import { AppError } from '../../../src/shared/http/errors.js';

const { asn1, pki, pkcs12 } = forge;

/** Builds a throw-away PFX; `otherName` adds an ICP-Brasil SubjectAltName entry. */
function makePfx(opts: { otherName?: { oid: string; value: string }; withKey?: boolean }): Buffer {
  const keys = pki.rsa.generateKeyPair(1024);
  const cert = pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '0a1b';
  cert.validity.notBefore = new Date('2026-01-01T00:00:00Z');
  cert.validity.notAfter = new Date('2027-01-01T00:00:00Z');
  cert.setSubject([{ name: 'commonName', value: 'TITULAR TESTE' }]);
  cert.setIssuer([{ name: 'commonName', value: 'TITULAR TESTE' }]);
  if (opts.otherName) {
    const other = asn1.create(asn1.Class.CONTEXT_SPECIFIC, 0, true, [
      asn1.create(
        asn1.Class.UNIVERSAL,
        asn1.Type.OID,
        false,
        asn1.oidToDer(opts.otherName.oid).getBytes(),
      ),
      asn1.create(asn1.Class.CONTEXT_SPECIFIC, 0, true, [
        asn1.create(asn1.Class.UNIVERSAL, asn1.Type.OCTETSTRING, false, opts.otherName.value),
      ]),
    ]);
    cert.setExtensions([
      {
        id: '2.5.29.17',
        value: asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [other]),
      },
    ]);
  }
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = pkcs12.toPkcs12Asn1(
    opts.withKey === false ? null : keys.privateKey,
    [cert],
    'senha',
    {
      algorithm: '3des',
    },
  );
  return Buffer.from(asn1.toDer(p12).getBytes(), 'binary');
}

function expectInvalid(fn: () => unknown, message: string): void {
  try {
    fn();
    expect.unreachable('should have thrown');
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect([
      (error as AppError).code,
      (error as AppError).status,
      (error as AppError).message,
    ]).toEqual(['INVALID_CERTIFICATE', 422, message]);
  }
}

describe('parsePfx', () => {
  it('reads the ICP-Brasil CNPJ of the test certificate', () => {
    const parsed = parsePfx(TEST_PFX, TEST_PFX_PASSWORD);
    expect(parsed.holderType).toBe('PJ');
    expect(parsed.cnpj).toBe(TEST_CNPJ);
    expect(parsed.cnpjBase).toBe(TEST_CNPJ.slice(0, 8));
    expect(parsed.cpf).toBeNull();
    expect(parsed.commonName.length).toBeGreaterThan(0);
  });

  it('computes fingerprint, serial and validity like node:crypto', () => {
    const parsed = parsePfx(TEST_PFX, TEST_PFX_PASSWORD);
    const x509 = new X509Certificate(extractPem(TEST_PFX, TEST_PFX_PASSWORD).certificatePem);
    expect(parsed.fingerprintSha256).toBe(x509.fingerprint256.replaceAll(':', '').toLowerCase());
    expect(parsed.serialNumber).toBe(x509.serialNumber.toLowerCase());
    expect(parsed.validFrom.getTime()).toBe(new Date(x509.validFrom).getTime());
    expect(parsed.validTo.getTime()).toBe(new Date(x509.validTo).getTime());
  });

  it('extracts PEM key and certificate that belong together', () => {
    const { privateKeyPem, certificatePem } = extractPem(TEST_PFX, TEST_PFX_PASSWORD);
    expect(privateKeyPem).toContain('PRIVATE KEY-----');
    expect(
      new X509Certificate(certificatePem).checkPrivateKey(createPrivateKey(privateKeyPem)),
    ).toBe(true);
  });

  it('rejects a wrong password in pt-BR', () => {
    expectInvalid(
      () => parsePfx(TEST_PFX, 'errada'),
      'Não foi possível abrir o certificado: senha incorreta ou arquivo inválido.',
    );
  });

  it('rejects bytes that are not a PFX', () => {
    expectInvalid(
      () => parsePfx(Buffer.from('not a pfx'), 'x'),
      'Não foi possível abrir o certificado: senha incorreta ou arquivo inválido.',
    );
  });

  it('reads the CPF of a PF certificate (OID 2.16.76.1.3.1, digits 9-19)', () => {
    const parsed = parsePfx(
      makePfx({
        otherName: { oid: '2.16.76.1.3.1', value: '01011990123456789090000000000000000000000000' },
      }),
      'senha',
    );
    expect([parsed.holderType, parsed.cpf, parsed.cnpj, parsed.cnpjBase]).toEqual([
      'PF',
      '12345678909',
      null,
      null,
    ]);
  });

  it('rejects a certificate without CNPJ or CPF', () => {
    expectInvalid(
      () => parsePfx(makePfx({}), 'senha'),
      'O certificado não contém CNPJ ou CPF do titular (padrão ICP-Brasil).',
    );
  });

  it('rejects a PFX without private key', () => {
    expectInvalid(
      () =>
        parsePfx(
          makePfx({ otherName: { oid: '2.16.76.1.3.3', value: '12345678000195' }, withKey: false }),
          'senha',
        ),
      'O certificado não contém a chave privada.',
    );
  });
});

describe('assertCertificateValid', () => {
  const parsed = { validTo: new Date('2026-11-01T03:00:00.000Z') } as Parameters<
    typeof assertCertificateValid
  >[0];

  it('rejects an expired certificate with the pt-BR date', () => {
    expectInvalid(
      () => assertCertificateValid(parsed, new Date('2026-11-27T12:00:00Z')),
      'O certificado está vencido desde 01/11/2026 00:00.',
    );
  });

  it('accepts a certificate still valid', () => {
    expect(() => assertCertificateValid(parsed, new Date('2026-10-01T00:00:00Z'))).not.toThrow();
  });
});
