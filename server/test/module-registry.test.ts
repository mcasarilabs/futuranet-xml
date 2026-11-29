import { describe, expect, it } from 'vitest';
import { modules } from '../src/modules/registry.js';

describe('module registry', () => {
  it('registers xml-manager with a kebab-case name', () => {
    const names = modules.map((m) => m.name);
    expect(names).toContain('xml-manager');
    for (const name of names) {
      expect(name).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
    }
  });
});
