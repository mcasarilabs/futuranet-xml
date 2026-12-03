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

  it('interpolates {name} params', () => {
    expect(t('common.pageOf', { page: 2, pages: 5 })).toBe('Página 2 de 5');
  });

  it('leaves placeholders without a param untouched', () => {
    expect(t('common.pageOf', { page: 1 })).toBe('Página 1 de {pages}');
  });

  it('has no empty values', () => {
    for (const value of Object.values(messages)) {
      expect(value.trim()).not.toBe('');
    }
  });
});
