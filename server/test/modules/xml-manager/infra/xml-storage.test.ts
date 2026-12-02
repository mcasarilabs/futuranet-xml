import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FsXmlStorage,
  documentStorageKey,
} from '../../../../src/modules/xml-manager/infra/xml-storage.js';

const KEY = '35261112345678000195550010000000011000000014';
const SHA = 'f'.repeat(64);
const base = {
  tenantId: 't1',
  cnpj: '12345678000195',
  docType: 'RES_NFE' as const,
  dhEmi: new Date('2026-11-20T13:00:00Z'),
  chNFe: KEY,
  nsu: 5,
  tpEvento: null,
  nSeqEvento: null,
  sha256: SHA,
};

describe('documentStorageKey', () => {
  it('uses tenant/cnpj/yyyy/mm/docType/chNFe.xml', () => {
    expect(documentStorageKey(base)).toBe(`t1/12345678000195/2026/11/RES_NFE/${KEY}.xml`);
  });

  it('takes the month in America/Sao_Paulo', () => {
    expect(documentStorageKey({ ...base, dhEmi: new Date('2026-12-01T01:00:00Z') })).toBe(
      `t1/12345678000195/2026/11/RES_NFE/${KEY}.xml`,
    );
  });

  it('suffixes events with tpEvento and nSeqEvento', () => {
    expect(
      documentStorageKey({ ...base, docType: 'RES_EVENTO', tpEvento: '110111', nSeqEvento: 1 }),
    ).toBe(`t1/12345678000195/2026/11/RES_EVENTO/${KEY}-110111-1.xml`);
  });

  it('falls back to nsu-<n> and an undated folder', () => {
    expect(
      documentStorageKey({ ...base, docType: 'UNKNOWN', dhEmi: null, chNFe: null, nsu: 7 }),
    ).toBe('t1/12345678000195/undated/UNKNOWN/nsu-7.xml');
  });

  it('falls back to the sha256 when there is neither key nor NSU', () => {
    expect(
      documentStorageKey({ ...base, docType: 'UNKNOWN', dhEmi: null, chNFe: null, nsu: null }),
    ).toBe(`t1/12345678000195/undated/UNKNOWN/${SHA}.xml`);
  });
});

describe('FsXmlStorage', () => {
  const root = () => mkdtempSync(join(tmpdir(), 'gx-xml-'));

  it('writes atomically, reads back and reports existence', async () => {
    const dir = root();
    const storage = new FsXmlStorage(dir);
    expect(await storage.exists('a/b/c.xml')).toBe(false);
    await storage.put('a/b/c.xml', '<resNFe>ç</resNFe>');
    expect(await storage.get('a/b/c.xml')).toBe('<resNFe>ç</resNFe>');
    expect(await storage.exists('a/b/c.xml')).toBe(true);
    expect(readdirSync(dirname(join(dir, 'a/b/c.xml')))).toEqual(['c.xml']);
  });

  it('overwrites an existing key', async () => {
    const storage = new FsXmlStorage(root());
    await storage.put('x.xml', '1');
    await storage.put('x.xml', '2');
    expect(await storage.get('x.xml')).toBe('2');
  });

  it.each(['../evil.xml', '/abs.xml', 'a\\b.xml'])('rejects the unsafe key %s', async (key) => {
    await expect(new FsXmlStorage(root()).put(key, 'x')).rejects.toThrow('invalid storage key');
  });
});
