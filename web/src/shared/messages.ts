/**
 * The single pt-BR message catalog (CLAUDE.md §5). Keys are English ids; values are pt-BR.
 * Every user-facing string in the web app must come from here.
 */
export const messages = {
  'shell.loading': 'Carregando…',
  'baseline.ready': 'Ambiente pronto para desenvolvimento.',
} as const;

export type MessageKey = keyof typeof messages;

export function t(key: MessageKey): string {
  return messages[key];
}
