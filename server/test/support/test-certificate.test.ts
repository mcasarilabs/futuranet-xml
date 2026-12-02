// server/test/support/test-certificate.test.ts
import forge from 'node-forge';
import { describe, expect, it } from 'vitest';
import { isValidCnpj } from '../../src/shared/ids/cnpj.js';
import { FIXTURE_DEST_CNPJ } from './fixtures.js';
import { TEST_CNPJ, TEST_PFX, TEST_PFX_PASSWORD } from './test-certificate.js';

const KEY_BAG = forge.pki.oids.pkcs8ShroudedKeyBag as string;
const CERT_BAG = forge.pki.oids.certBag as string;

function openPfx(password: string) {
  const p12 = forge.pkcs12.pkcs12FromAsn1(
    forge.asn1.fromDer(TEST_PFX.toString('binary')),
    password,
  );
  const keyBags = p12.getBags({ bagType: KEY_BAG })[KEY_BAG] ?? [];
  const certBags = p12.getBags({ bagType: CERT_BAG })[CERT_BAG] ?? [];
  return { keyBags, certBags };
}

describe('test A1 certificate', () => {
  it('uses a CNPJ with valid check digits, shared with the SEFAZ fixtures', () => {
    expect(TEST_CNPJ).toBe('12345678000195');
    expect(isValidCnpj(TEST_CNPJ)).toBe(true);
    expect(TEST_CNPJ).toBe(FIXTURE_DEST_CNPJ);
  });

  it('opens with the password and holds one private key and one certificate', () => {
    const { keyBags, certBags } = openPfx(TEST_PFX_PASSWORD);
    expect(keyBags).toHaveLength(1);
    expect(certBags).toHaveLength(1);
  });

  it('has the ICP-Brasil style subject CN', () => {
    const cert = openPfx(TEST_PFX_PASSWORD).certBags[0]?.cert;
    expect(cert?.subject.getField('CN')?.value).toBe('EMPRESA TESTE LTDA:12345678000195');
  });

  it('is valid from 2026-01-01 to 2027-01-01', () => {
    const cert = openPfx(TEST_PFX_PASSWORD).certBags[0]?.cert;
    expect(cert?.validity.notBefore.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(cert?.validity.notAfter.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('carries the CNPJ in subjectAltName otherName OID 2.16.76.1.3.3', () => {
    const cert = openPfx(TEST_PFX_PASSWORD).certBags[0]?.cert;
    const ext = cert?.extensions.find((e: { id: string }) => e.id === '2.5.29.17') as {
      value: string;
    };
    const san = forge.asn1.fromDer(ext.value);
    const otherName = (san.value as forge.asn1.Asn1[])[0] as forge.asn1.Asn1;
    const [oid, explicit] = otherName.value as forge.asn1.Asn1[];
    expect(forge.asn1.derToOid(oid?.value as string)).toBe('2.16.76.1.3.3');
    expect(((explicit?.value as forge.asn1.Asn1[])[0] as forge.asn1.Asn1).value).toBe(
      '12345678000195',
    );
  });

  it('rejects a wrong password', () => {
    expect(() => openPfx('wrong')).toThrow();
  });
});
