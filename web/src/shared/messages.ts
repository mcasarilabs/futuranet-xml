/**
 * The single pt-BR message catalog (CLAUDE.md §5). Keys are English ids; values are pt-BR.
 * Every user-facing string in the web app must come from here.
 */
export const messages = {
  'shell.loading': 'Carregando…',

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

  'login.subtitle': 'Acesse com seu e-mail e senha.',
  'login.email': 'E-mail',
  'login.password': 'Senha',
  'login.submit': 'Entrar',
  'login.submitting': 'Entrando…',
  'login.error.email': 'Informe o e-mail.',
  'login.error.password': 'Informe a senha.',

  'platform.title': 'Área da plataforma',
  'platform.unavailable':
    'O console da plataforma ainda não está disponível nesta versão. Use os comandos da CLI.',

  'nav.mainMenu': 'Menu principal',
  'nav.collapse': 'Recolher menu',
  'nav.expand': 'Expandir menu',
  'nav.group.xmlManager': 'Gestor de XML',
  'nav.dashboard': 'Painel',
  'nav.explorer': 'Explorador de XML',
  'nav.lookup': 'Consulta por chave',
  'nav.recovery': 'Fila de recuperação',
  'nav.sefazLog': 'Log SEFAZ',
  'nav.group.registry': 'Cadastros',
  'nav.companies': 'Empresas',
  'nav.certificates': 'Certificados',
  'nav.group.system': 'Sistema',
  'nav.settings': 'Configurações',
  'nav.users': 'Usuários',
  'nav.badge.pending': '{count} pendentes',
  'nav.health.ok': 'Status: operacional',
  'nav.health.warning': 'Status: instável',
  'nav.health.danger': 'Status: bloqueio ou pausa',

  'sefaz.health.label': 'SEFAZ Nacional',
  'sefaz.health.operational': 'Operacional',
  'sefaz.health.unstable': 'Instável',
  'sefaz.health.unavailable': 'Indisponível',
  'sefaz.health.unknown': 'Sem leituras',
  'userMenu.open': 'Menu do usuário: {name}',
  'userMenu.logout': 'Sair',
  'header.search.label': 'Busca global',
  'header.search.placeholder': 'Buscar por chave de 44 dígitos, CNPJ ou número…',
  'header.period.label': 'Período',

  'notifications.open': 'Notificações',
  'notifications.openWithCount': 'Notificações — {count} não lidas',
  'notifications.empty': 'Nenhuma notificação.',
  'notifications.markRead': 'Marcar como lida',

  'notFound.title': 'Página não encontrada',
  'notFound.description': 'O endereço acessado não existe.',

  'sync.status.active': 'Ativo',
  'sync.status.waitingWindow': 'Aguardando janela de 1h',
  'sync.status.locked': 'Bloqueado (656)',
  'sync.status.recovering': 'Recuperando lacunas',
  'sync.status.recoveringProgress': 'Recuperando lacunas • {done} / {total} NSUs',
  'sync.status.backoff': 'SEFAZ indisponível',
  'sync.status.backoffRetry': 'SEFAZ indisponível — nova tentativa em {countdown}',
  'sync.status.pausedAuth': 'Pausado — erro de certificado',
  'sync.status.pausedAudit': 'Pausado — requer revisão',
  'sync.status.disabled': 'Desativado',
  'sync.status.withCountdown': '{label} • {countdown}',
  'document.label.nfe': 'NF-e nº {number}',
  'document.label.event': 'Evento • {name}',
  'document.label.unknown': 'Documento não identificado',
  'document.status.authorized': 'Autorizada',
  'document.status.canceled': 'Cancelada',
  'document.status.denied': 'Denegada',
  'document.status.awaitingCiencia': 'Aguardando ciência',
  'document.status.cienciaSent': 'Ciência enviada',
  'document.status.cienciaRegistered': 'Ciência registrada',
  'document.status.event': 'Evento',

  'dashboard.kpi.received': 'XMLs Recebidos',
  'dashboard.kpi.receivedChange': '{value} este mês',
  'dashboard.kpi.totalValue': 'Valor Total Movimentado',
  'dashboard.kpi.totalValueCaption': 'NF-e',
  'dashboard.kpi.recovery': 'Fila de Recuperação',
  'dashboard.kpi.recoveryPending': '{count} pendentes',
  'dashboard.kpi.recoveryActive': 'Reprocessamento automático ativo',
  'dashboard.kpi.recoveryNone': 'Nenhuma lacuna',
  'dashboard.kpi.sync': 'Sincronização SEFAZ',
  'dashboard.kpi.lastRead': 'Última leitura há {minutes} min',
  'dashboard.kpi.lastReadNow': 'Última leitura há menos de 1 min',
  'dashboard.kpi.noReads': 'Nenhuma leitura nas últimas 24 h',

  'dashboard.chart.title': 'Volume de Captura Diária',
  'dashboard.chart.fullNfe': 'NF-e completa',
  'dashboard.chart.summaries': 'Resumos e eventos',
  'dashboard.chart.total': 'Total',
  'dashboard.chart.summary': '{count} documentos capturados no período',
  'dashboard.chart.empty': 'Nenhum documento capturado no período.',

  'lookup.quick.title': 'Consulta Rápida por Chave',
  'lookup.input.label': 'Chave de acesso',
  'lookup.input.placeholder': '44 dígitos da chave de acesso',
  'lookup.submit': 'Consultar',
  'lookup.submitting': 'Consultando…',
  'lookup.error.length': 'Informe os 44 dígitos da chave de acesso.',
  'lookup.error.checkDigit': 'Chave de acesso inválida: dígito verificador não confere.',
  'lookup.found': 'Documento encontrado e armazenado.',
  'lookup.openDocument': 'Abrir no Explorador',
  'lookup.selectCompany': 'Selecione um CNPJ no menu lateral para consultar.',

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
