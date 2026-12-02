// server/test/modules/xml-manager/sefaz/signer.test.ts
import { X509Certificate } from 'node:crypto';
import { SignedXml } from 'xml-crypto';
import { describe, expect, it } from 'vitest';
import { buildCienciaEvento } from '../../../../src/modules/xml-manager/sefaz/event-request.js';
import { pfxToSigningKey, signEvento } from '../../../../src/modules/xml-manager/sefaz/signer.js';
import { FIXTURE_CH_NFE, FIXTURE_DEST_CNPJ } from '../../../support/fixtures.js';
import { TEST_PFX, TEST_PFX_PASSWORD } from '../../../support/test-certificate.js';

const key = pfxToSigningKey(TEST_PFX, TEST_PFX_PASSWORD);
const evento = buildCienciaEvento({
  tpAmb: 1,
  cnpj: FIXTURE_DEST_CNPJ,
  chNFe: FIXTURE_CH_NFE,
  dhEvento: '2026-11-27T09:00:00-03:00',
});
const signed = signEvento(evento, key);
const ID = `ID210210${FIXTURE_CH_NFE}01`;

function verify(xml: string): boolean {
  const verifier = new SignedXml({ publicCert: key.certificatePem });
  verifier.loadSignature(/<Signature[\s\S]*<\/Signature>/.exec(xml)?.[0] ?? '');
  return verifier.checkSignature(xml);
}

describe('pfxToSigningKey', () => {
  it('extracts the private key and certificate as PEM', () => {
    expect(key.privateKeyPem).toContain('-----BEGIN RSA PRIVATE KEY-----');
    expect(new X509Certificate(key.certificatePem).subject).toContain(
      'CN=EMPRESA TESTE LTDA:12345678000195',
    );
  });

  it('rejects a wrong password without echoing it', () => {
    expect(() => pfxToSigningKey(TEST_PFX, 'wrong-pass')).toThrow(
      'Invalid certificate password or corrupt PFX',
    );
  });
});

describe('signEvento', () => {
  it('references the infEvento Id', () => {
    expect(signed).toContain(`<Reference URI="#${ID}">`);
  });

  it('uses RSA-SHA1, SHA-1 digest, enveloped + C14N transforms', () => {
    expect(signed).toContain(
      '<SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"/>',
    );
    expect(signed).toContain('<DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"/>');
    expect(signed).toContain(
      '<CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>',
    );
    expect(signed).toContain(
      '<Transforms><Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"/>' +
        '<Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/></Transforms>',
    );
  });

  it('places Signature right after infEvento, inside evento, with no whitespace between tags', () => {
    expect(signed).toMatch(
      /<\/infEvento><Signature xmlns="http:\/\/www\.w3\.org\/2000\/09\/xmldsig#">[\s\S]*<\/Signature><\/evento>$/,
    );
    expect(signed).not.toMatch(/>\s+</);
  });

  it('embeds the signer certificate in KeyInfo/X509Data', () => {
    const body = key.certificatePem.replace(/-----(BEGIN|END) CERTIFICATE-----|\s/g, '');
    expect(signed).toContain(`<X509Certificate>${body}</X509Certificate>`);
  });

  it('verifies with xml-crypto', () => {
    expect(verify(signed)).toBe(true);
  });

  it('fails verification after tampering', () => {
    expect(verify(signed.replace('<cOrgao>91</cOrgao>', '<cOrgao>35</cOrgao>'))).toBe(false);
  });

  it('refuses XML without an infEvento Id', () => {
    expect(() => signEvento('<evento><infEvento/></evento>', key)).toThrow();
  });
});
