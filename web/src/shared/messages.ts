/**
 * The single pt-BR message catalog (CLAUDE.md §5). Keys are English ids; values are pt-BR.
 * Every user-facing string in the web app must come from here.
 */
export const messages = {
  'shell.loading': 'Carregando…',
  'baseline.ready': 'Ambiente pronto para desenvolvimento.',

  'common.save': 'Salvar',
  'common.cancel': 'Cancelar',
  'common.close': 'Fechar',
  'common.previous': 'Anterior',
  'common.next': 'Próxima',
  'common.pageOf': 'Página {page} de {pages}',
  'common.all': 'Todos',
  'common.empty': 'Nenhum registro encontrado.',
  'common.dash': '—',
  'common.yes': 'Sim',
  'common.no': 'Não',

  'company.headOffice': 'Matriz',
  'company.branch': 'Filial',
  'company.branchNamed': 'Filial {name}',
  'company.option': '{kind} • CNPJ {cnpj}',
  'cnpjSelector.all': 'Todos os CNPJs',
  'cnpjSelector.label': 'Selecionar CNPJ',

  'toast.close': 'Fechar notificação',

  'errors.unexpected': 'Ocorreu um erro inesperado. Tente novamente.',
  'errors.network': 'Não foi possível conectar ao servidor. Verifique sua conexão.',
} as const;

export type MessageKey = keyof typeof messages;

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  return messages[key].replace(/\{(\w+)\}/g, (m, name: string) =>
    params && name in params ? String(params[name]) : m,
  );
}
