import { describe, expect, it } from 'vitest';
import { webModules } from './registry';
import { coreNavGroups } from '../shared/layout/core-nav';

describe('web module registry', () => {
  it('registers the xml-manager navigation group', () => {
    const [xm] = webModules;
    expect(webModules.map((m) => m.id)).toEqual(['xml-manager']);
    expect(xm?.navGroup.labelKey).toBe('nav.group.xmlManager');
    expect(xm?.navGroup.items.map((i) => [i.path, i.badge ?? null])).toEqual([
      ['/xml-manager/dashboard', null],
      ['/xml-manager/explorer', null],
      ['/xml-manager/lookup', null],
      ['/xml-manager/recovery', 'recoveryCount'],
      ['/xml-manager/sefaz-log', 'sefazHealth'],
    ]);
  });
  it('defines the shared Cadastros and Sistema groups', () => {
    expect(coreNavGroups.map((g) => [g.id, g.labelKey, g.items.map((i) => i.path)])).toEqual([
      ['registry', 'nav.group.registry', ['/companies', '/certificates']],
      ['system', 'nav.group.system', ['/settings', '/users']],
    ]);
  });
});
