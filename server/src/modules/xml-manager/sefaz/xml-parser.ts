import { XMLParser } from 'fast-xml-parser';

/** Thrown when a SEFAZ payload is not the XML (or the shape) we expect. */
export class SefazResponseFormatError extends Error {
  override name = 'SefazResponseFormatError';
}

/**
 * Parses SEFAZ XML namespace-agnostically: tag prefixes are dropped, attributes are prefixed
 * with `@_`, and every value stays a string (NSUs and money keep their exact text).
 */
export function parseSefazXml(
  xml: string,
  arrayTags: readonly string[] = [],
): Record<string, unknown> {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    removeNSPrefix: true,
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    isArray: (name) => arrayTags.includes(name),
  });
  try {
    return parser.parse(xml) as Record<string, unknown>;
  } catch (cause) {
    throw new SefazResponseFormatError(`Malformed XML: ${String(cause)}`);
  }
}

/** Text of a parsed node: string, number or an object carrying `#text`; otherwise null. */
export function textOf(node: unknown): string | null {
  if (typeof node === 'string') return node.trim();
  if (typeof node === 'number') return String(node);
  if (typeof node === 'object' && node !== null && '#text' in node) {
    return textOf((node as Record<string, unknown>)['#text']);
  }
  return null;
}
