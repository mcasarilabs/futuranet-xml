// server/scripts/generate-test-certificate.ts — run: pnpm --filter @gestorxml/server generate:test-cert
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import forge from 'node-forge';

const CNPJ = '12345678000195';
const PASSWORD = 'test1234';
const OUT = new URL('../test/fixtures/certs/test-a1.pfx', import.meta.url);

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const keyPem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
const key = forge.pki.privateKeyFromPem(keyPem);
const cert = forge.pki.createCertificate();
cert.publicKey = forge.pki.publicKeyFromPem(
  publicKey.export({ type: 'spki', format: 'pem' }).toString(),
);
cert.serialNumber = '01';
cert.validity.notBefore = new Date('2026-01-01T00:00:00.000Z');
cert.validity.notAfter = new Date('2027-01-01T00:00:00.000Z');
const subject = [
  { name: 'countryName', value: 'BR' },
  { name: 'organizationName', value: 'ICP-Brasil' },
  { name: 'commonName', value: `EMPRESA TESTE LTDA:${CNPJ}` },
];
cert.setSubject(subject);
cert.setIssuer(subject); // self-signed test certificate

const { asn1 } = forge;
// otherName ::= [0] { type-id OID 2.16.76.1.3.3, value [0] EXPLICIT OCTET STRING "<cnpj>" }
// (node-forge encodes otherName as a primitive [0], which is invalid DER: built by hand.)
const otherName = asn1.create(asn1.Class.CONTEXT_SPECIFIC, 0, true, [
  asn1.create(
    asn1.Class.UNIVERSAL,
    asn1.Type.OID,
    false,
    asn1.oidToDer('2.16.76.1.3.3').getBytes(),
  ),
  asn1.create(asn1.Class.CONTEXT_SPECIFIC, 0, true, [
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.OCTETSTRING, false, CNPJ),
  ]),
]);
const san = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [otherName]);
cert.setExtensions([
  { name: 'basicConstraints', cA: false },
  { name: 'keyUsage', digitalSignature: true, nonRepudiation: true, keyEncipherment: true },
  { name: 'extKeyUsage', clientAuth: true, emailProtection: true },
  { id: '2.5.29.17', critical: false, value: asn1.toDer(san).getBytes() },
]);
cert.sign(key, forge.md.sha256.create());

const p12 = forge.pkcs12.toPkcs12Asn1(key, [cert], PASSWORD, {
  algorithm: '3des',
  friendlyName: 'test-a1',
});
const pfx = Buffer.from(asn1.toDer(p12).getBytes(), 'binary');
mkdirSync(new URL('.', OUT), { recursive: true });
writeFileSync(OUT, pfx);
process.stdout.write(`Wrote ${OUT.pathname} (${pfx.length} bytes)\n`);
