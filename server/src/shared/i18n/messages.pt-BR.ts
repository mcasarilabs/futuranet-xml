/**
 * Server-side user-facing messages (pt-BR). Keys are English dotted ids (CLAUDE.md §5).
 * Placeholders use {name}.
 */
export const serverMessages = {
  'errors.validationFailed': 'Dados inválidos. Verifique os campos e tente novamente.',
  'errors.unauthenticated': 'Sessão expirada ou inválida. Faça login novamente.',
  'errors.forbidden': 'Você não tem permissão para realizar esta ação.',
  'errors.notFound': 'Recurso não encontrado.',
  'auth.tooManyAttempts': 'Muitas tentativas de login. Aguarde 15 minutos e tente novamente.',
  'users.notFound': 'Usuário não encontrado.',
  'users.emailTaken': 'Já existe um usuário com este e-mail.',
  'users.passwordTooShort': 'A senha deve ter pelo menos 10 caracteres.',
  'users.cannotDemoteSelf': 'Você não pode remover o seu próprio acesso de administrador.',
  'notifications.notFound': 'Notificação não encontrada.',
  'registry.unavailable':
    'Não foi possível consultar a Receita agora. Preencha os dados manualmente ou tente novamente.',
  'registry.notFound': 'CNPJ não encontrado na Receita Federal.',
  'registry.serproNotConfigured':
    'A consulta pela Serpro ainda não está configurada. Preencha os dados manualmente.',
  'companies.invalidCnpj': 'CNPJ inválido. Verifique os 14 dígitos.',
  'companies.notFound': 'Empresa não encontrada.',
  'companies.invalidUf': 'UF inválida.',
  'companies.invalidInitialNsu': 'O NSU inicial deve ser um número inteiro maior ou igual a zero.',
  'companies.duplicate': 'Este CNPJ já está cadastrado neste ambiente.',
  'certificates.notFound': 'Certificado não encontrado.',
  'certificates.mismatch':
    'O certificado selecionado não pertence à raiz deste CNPJ. Selecione o certificado da empresa.',
  'certificates.pfNotSupported':
    'Certificados de pessoa física (CPF) ainda não podem ser vinculados a empresas.',
  'certificates.duplicate': 'Este certificado já foi enviado.',
  'certificates.inUse': 'Este certificado está vinculado a empresas e não pode ser excluído.',
  'certificates.uploadMissing': 'Envie o arquivo do certificado (.pfx ou .p12) e a senha.',
  'import.invalidXml': 'O arquivo não é um XML válido.',
  'import.unsupportedType':
    'Tipo de documento não suportado. Aceitos: NF-e (procNFe/nfeProc), resumo de NF-e (resNFe), resumo de evento (resEvento) e evento (procEventoNFe).',
  'import.notXml': 'Apenas arquivos .xml ou .zip são aceitos.',
  'import.invalidZip': 'O arquivo .zip está corrompido ou não pôde ser lido.',
  'lookup.invalidKey': 'Chave de acesso inválida. Informe os 44 dígitos da NF-e.',
  'lookup.transportError':
    'Não foi possível comunicar com a SEFAZ. Tente novamente em alguns minutos.',
  'lookup.notFound137': 'Nenhuma NF-e encontrada na SEFAZ para esta chave de acesso.',
  'lookup.rejected': 'A SEFAZ não retornou o documento: {xMotivo} (código {cStat}).',
  'import.tooLarge': 'O arquivo excede o limite de 200 MB.',
  'import.companyRequired': 'Selecione a empresa de destino da importação.',
  'import.fileRequired': 'Envie um arquivo .xml ou .zip.',
  'ciencia.notApplicable':
    'A ciência da operação só pode ser registrada para resumos de NF-e autorizadas.',
  'export.notFound': 'Um ou mais documentos não foram encontrados.',
  'export.tooMany':
    'A exportação está limitada a {max} arquivos. Refine os filtros e tente novamente.',
  'export.empty': 'Nenhum documento encontrado para exportar.',
  'export.selectionRequired': 'Informe os documentos ou um filtro para exportar.',
  'documents.fileMissing': 'Arquivo XML não encontrado no armazenamento.',
  'documents.notFound': 'Documento não encontrado.',
  'period.invalid': 'O período informado é inválido.',
  'auth.invalidCredentials': 'E-mail ou senha inválidos.',
  'http.unsupportedContentType': 'Formato de requisição não suportado. Envie os dados em JSON.',
  'errors.conflict': 'A operação conflita com o estado atual do registro.',
  'errors.internal': 'Erro interno. Tente novamente em instantes.',
  'errors.companyLocked': 'CNPJ bloqueado pela SEFAZ (consumo indevido) até {until}.',
  'errors.companyBackoff': 'SEFAZ indisponível para este CNPJ. Nova tentativa a partir de {until}.',
  'errors.companyPaused': 'Sincronização pausada para este CNPJ. Verifique o painel.',
  'errors.windowNotOpen': 'Aguardando a janela de 1 hora da SEFAZ até {until}.',
  'errors.quotaExceeded':
    'Limite de {limit} consultas por hora atingido ({used}/{limit}). Tente novamente a partir de {retryAt}.',
  'errors.certificate.unreadable':
    'Não foi possível abrir o certificado: senha incorreta ou arquivo inválido.',
  'errors.certificate.noPrivateKey': 'O certificado não contém a chave privada.',
  'errors.certificate.noHolderId':
    'O certificado não contém CNPJ ou CPF do titular (padrão ICP-Brasil).',
  'errors.certificate.expired': 'O certificado está vencido desde {validTo}.',
  'errors.certificate.missing': 'Nenhum certificado digital vinculado a este CNPJ.',
  'syncAdmin.invalidStatus': 'Esta ação não está disponível no status atual da sincronização.',
  'syncAdmin.gapTooLargeNeedsDecision':
    'A lacuna de NSUs é grande demais: use "Aceitar lacuna" ou "Ressincronizar".',
  'syncAdmin.invalidNsu': 'NSU inválido: informe um número inteiro entre 0 e 999999999999999.',
  'notification.SYNC_MANUAL_RESYNC':
    'Ressincronização manual: NSU local definido como {nsu}; {discarded} NSU(s) pendente(s) descartado(s).',
  'recovery.discardedByResync': 'Descartado por ressincronização manual',
  'notification.CERT_EXPIRING_30':
    'O certificado digital {commonName} vence em 30 dias ({validTo}).',
  'notification.CERT_EXPIRING_15':
    'O certificado digital {commonName} vence em 15 dias ({validTo}).',
  'notification.CERT_EXPIRING_7': 'O certificado digital {commonName} vence em 7 dias ({validTo}).',
  'notification.CERT_EXPIRED':
    'O certificado digital {commonName} venceu em {validTo}. A sincronização ficará parada até a troca do certificado.',
  'notification.SYNC_PAUSED_AUTH':
    'Sincronização pausada: a SEFAZ recusou o certificado digital (cStat {cStat}). Verifique o certificado e clique em "Retomar".',
  'notification.SYNC_AUDIT_589':
    'Sincronização pausada: a SEFAZ informou NSU maior que o último disponível (cStat 589). Revise e use "Ressincronizar".',
  'notification.SYNC_REQUEST_INVALID':
    'Sincronização pausada: a SEFAZ rejeitou a requisição como inválida (cStat {cStat}). Acione o suporte antes de clicar em "Retomar".',
  'notification.SYNC_GAP_TOO_LARGE':
    'Sincronização pausada: lacuna de {count} NSUs ({fromNsu} a {toNsu}) excede o limite de recuperação automática. Escolha "Aceitar lacuna" ou "Ressincronizar".',
  'notification.SEFAZ_UNAVAILABLE':
    'SEFAZ indisponível após 3 tentativas seguidas. O sistema continuará tentando automaticamente.',
} as const satisfies Record<string, string>;

export type MessageKey = keyof typeof serverMessages;

/** Renders a catalog message; throws when a {placeholder} has no param. */
export function msg(key: MessageKey, params: Record<string, string | number> = {}): string {
  return serverMessages[key].replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`missing message param "${name}" for ${key}`);
    return String(value);
  });
}

/** `dd/MM/yyyy HH:mm` in America/Sao_Paulo. */
export function formatDateTimePt(date: Date): string {
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${part('day')}/${part('month')}/${part('year')} ${part('hour')}:${part('minute')}`;
}
