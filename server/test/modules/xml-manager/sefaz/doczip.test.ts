// server/test/modules/xml-manager/sefaz/doczip.test.ts
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  DocZipDecodeError,
  decodeDocZip,
} from '../../../../src/modules/xml-manager/sefaz/doczip.js';
import { gzipBase64, loadFixture } from '../../../support/fixtures.js';

describe('decodeDocZip', () => {
  it('decodes base64 + gzip back to the original XML', () => {
    const xml = loadFixture('doc-res-nfe.xml');
    expect(decodeDocZip(gzipBase64(xml))).toBe(xml);
  });

  it('decodes UTF-8 accented text', () => {
    expect(decodeDocZip(gzipBase64('<xNome>AÇÚCAR SÃO JOÃO</xNome>'))).toBe(
      '<xNome>AÇÚCAR SÃO JOÃO</xNome>',
    );
  });

  it('ignores whitespace and line breaks inside the base64 text', () => {
    const b64 = gzipBase64(loadFixture('doc-res-evento-110111.xml'));
    const wrapped = (b64.match(/.{1,76}/g) ?? []).join('\n');
    expect(decodeDocZip(`\n  ${wrapped}\n`)).toBe(loadFixture('doc-res-evento-110111.xml'));
  });
});

describe('decodeDocZip — Review Focus 3: corrupt docZip', () => {
  const truncated = gzipBase64(loadFixture('doc-proc-nfe.xml')).slice(0, 20);

  it.each([
    ['corrupt base64', '@@@not-base64@@@'],
    ['valid base64 that is not gzip', Buffer.from('<resNFe/>').toString('base64')],
    ['truncated gzip stream', truncated],
    ['empty content', ''],
  ])('throws DocZipDecodeError for %s', (_label, input) => {
    expect(() => decodeDocZip(input)).toThrow(DocZipDecodeError);
  });

  it('throws DocZipDecodeError for gzip content that is not valid UTF-8', () => {
    const b64 = gzipSync(Buffer.from([0xff, 0xfe, 0xfd])).toString('base64');
    expect(() => decodeDocZip(b64)).toThrow(DocZipDecodeError);
  });

  it('keeps the underlying zlib error as cause', () => {
    let caught: unknown;
    try {
      decodeDocZip(Buffer.from('<resNFe/>').toString('base64'));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(DocZipDecodeError);
    expect((caught as DocZipDecodeError).cause).toBeInstanceOf(Error);
  });
});
