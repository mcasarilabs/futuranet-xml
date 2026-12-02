import { randomUUID } from 'node:crypto';
import { access, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { DocType } from '../domain/document-types.js';

export interface XmlStorage {
  put(key: string, xml: string): Promise<void>;
  get(key: string): Promise<string>;
  exists(key: string): Promise<boolean>;
}

function fullPath(root: string, key: string): string {
  if (key.includes('..') || key.startsWith('/') || key.includes('\\')) {
    throw new Error('invalid storage key');
  }
  return join(root, key);
}

/** XMLs on the local filesystem under `root`. Writes are atomic: temp file + rename. */
export class FsXmlStorage implements XmlStorage {
  constructor(private readonly root: string) {}

  async put(key: string, xml: string): Promise<void> {
    const full = fullPath(this.root, key);
    await mkdir(dirname(full), { recursive: true });
    const temp = `${full}.${randomUUID()}.tmp`;
    await writeFile(temp, xml, 'utf8');
    await rename(temp, full);
  }

  async get(key: string): Promise<string> {
    return readFile(fullPath(this.root, key), 'utf8');
  }

  async exists(key: string): Promise<boolean> {
    try {
      await access(fullPath(this.root, key));
      return true;
    } catch {
      return false;
    }
  }
}

/** `tenant/cnpj/yyyy/mm/docType/<name>.xml`; yyyy/mm in America/Sao_Paulo, `undated` without dhEmi. */
export function documentStorageKey(p: {
  tenantId: string;
  cnpj: string;
  docType: DocType;
  dhEmi: Date | null;
  chNFe: string | null;
  nsu: number | null;
  tpEvento: string | null;
  nSeqEvento: number | null;
  sha256: string;
}): string {
  let period = 'undated';
  if (p.dhEmi) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(p.dhEmi);
    const year = parts.find((part) => part.type === 'year')?.value ?? '0000';
    const month = parts.find((part) => part.type === 'month')?.value ?? '00';
    period = `${year}/${month}`;
  }
  let name: string;
  if (p.chNFe) {
    name = p.chNFe + (p.tpEvento ? `-${p.tpEvento}-${p.nSeqEvento ?? 1}` : '');
  } else if (p.nsu !== null) {
    name = `nsu-${p.nsu}`;
  } else {
    name = p.sha256;
  }
  return `${p.tenantId}/${p.cnpj}/${period}/${p.docType}/${name}.xml`;
}
