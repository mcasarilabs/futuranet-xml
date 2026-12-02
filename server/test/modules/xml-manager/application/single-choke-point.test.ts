import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../../../../src', import.meta.url));
const ALLOWED = new Set([
  'modules/xml-manager/application/sefaz-gateway.ts',
  'modules/xml-manager/sefaz/https-transport.ts',
]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? files(full) : full.endsWith('.ts') ? [full] : [];
  });
}

describe('single SEFAZ choke point', () => {
  it('only SefazGateway calls SefazTransport.post', () => {
    const offenders = files(SRC)
      .map((f) => relative(SRC, f).replaceAll('\\', '/'))
      .filter((rel) => !ALLOWED.has(rel))
      .filter((rel) => /\btransport\.post\(/i.test(readFileSync(join(SRC, rel), 'utf8')));
    expect(offenders).toEqual([]);
  });
});
