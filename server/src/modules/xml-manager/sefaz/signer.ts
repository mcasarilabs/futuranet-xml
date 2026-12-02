import forge from 'node-forge';
import { SignedXml } from 'xml-crypto';

export interface SigningKey {
  privateKeyPem: string;
  certificatePem: string;
}

const PFX_ERROR = 'Invalid certificate password or corrupt PFX';
const KEY_BAG = forge.pki.oids.keyBag as string;
const SHROUDED_KEY_BAG = forge.pki.oids.pkcs8ShroudedKeyBag as string;
const CERT_BAG = forge.pki.oids.certBag as string;

/**
 * Opens an A1 PFX and returns the PEM private key and the certificate that matches it (a PFX
 * may also carry the CA chain). The error never echoes the passphrase or any key material.
 */
export function pfxToSigningKey(pfx: Buffer, passphrase: string): SigningKey {
  try {
    const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(pfx.toString('binary')), passphrase);
    const keyBag =
      p12.getBags({ bagType: SHROUDED_KEY_BAG })[SHROUDED_KEY_BAG]?.[0] ??
      p12.getBags({ bagType: KEY_BAG })[KEY_BAG]?.[0];
    const privateKey = keyBag?.key as forge.pki.rsa.PrivateKey | undefined;
    if (!privateKey) throw new Error('no private key');
    const cert = (p12.getBags({ bagType: CERT_BAG })[CERT_BAG] ?? [])
      .map((bag) => bag.cert)
      .find(
        (candidate) =>
          candidate !== undefined &&
          (candidate.publicKey as forge.pki.rsa.PublicKey).n.compareTo(privateKey.n) === 0,
      );
    if (!cert) throw new Error('no matching certificate');
    return {
      privateKeyPem: forge.pki.privateKeyToPem(privateKey),
      certificatePem: forge.pki.certificateToPem(cert),
    };
  } catch {
    throw new Error(PFX_ERROR);
  }
}

const INF_EVENTO_XPATH = "//*[local-name(.)='infEvento']";

/**
 * Signs an <evento> (enveloped XMLDSig over infEvento, RSA-SHA1, SHA-1 digest, C14N) and
 * returns it with the <Signature> placed right after </infEvento>.
 */
export function signEvento(eventoXml: string, key: SigningKey): string {
  if (!/<infEvento\s[^>]*Id="ID\d+"/.test(eventoXml)) {
    throw new Error('evento has no infEvento with an Id to sign');
  }
  const sig = new SignedXml({
    privateKey: key.privateKeyPem,
    publicCert: key.certificatePem, // makes KeyInfo contain X509Data/X509Certificate
    signatureAlgorithm: 'http://www.w3.org/2000/09/xmldsig#rsa-sha1',
    canonicalizationAlgorithm: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
  });
  sig.addReference({
    xpath: INF_EVENTO_XPATH,
    digestAlgorithm: 'http://www.w3.org/2000/09/xmldsig#sha1',
    transforms: [
      'http://www.w3.org/2000/09/xmldsig#enveloped-signature',
      'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
    ],
  });
  sig.computeSignature(eventoXml, {
    location: { reference: INF_EVENTO_XPATH, action: 'after' },
  });
  return sig.getSignedXml();
}
