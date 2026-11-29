import { describe, expect, it } from 'vitest';
import { messages, t } from './messages';

describe('pt-BR message catalog', () => {
  it('returns the message for a key', () => {
    expect(t('shell.loading')).toBe('Carregando…');
  });

  it('uses English dotted ids as keys', () => {
    for (const key of Object.keys(messages)) {
      expect(key).toMatch(/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/);
    }
  });
});
