import { gunzipSync } from 'node:zlib';

/** Thrown when a docZip cannot be turned back into UTF-8 XML text. */
export class DocZipDecodeError extends Error {
  override name = 'DocZipDecodeError';

  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
  }
}

const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/**
 * Decodes a SEFAZ docZip: Base64 → gunzip → UTF-8. Strict on purpose: Node's Buffer silently
 * drops invalid base64 characters, so the alphabet is validated first.
 */
export function decodeDocZip(base64: string): string {
  const clean = base64.replace(/\s+/g, '');
  if (clean.length === 0 || !BASE64_PATTERN.test(clean)) {
    throw new DocZipDecodeError('docZip is not valid base64');
  }
  let raw: Buffer;
  try {
    raw = gunzipSync(Buffer.from(clean, 'base64'));
  } catch (cause) {
    throw new DocZipDecodeError('docZip is not valid gzip', { cause });
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(raw);
  } catch (cause) {
    throw new DocZipDecodeError('docZip is not valid UTF-8', { cause });
  }
}
