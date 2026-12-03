import type {
  AuthUserView,
  CertificateView,
  CompanyView,
  DashboardCompanyRow,
  DashboardView,
  DocumentDetail,
  DocumentListItem,
  NotificationView,
  Paged,
  RecoveryItemView,
  SefazRequestView,
  SyncStateView,
  UserView,
} from '../shared/api/types';

export const NOW = new Date('2026-11-29T15:00:00.000Z');
export const VALID_ACCESS_KEY = '35261198765432000198550010004829101123456780';
export const OTHER_ACCESS_KEY = '35261198765432000198550010004829081876543216';

export const ADMIN: AuthUserView = {
  id: 'u-admin',
  kind: 'CUSTOMER',
  tenantId: 't-1',
  role: 'admin',
  name: 'Marina Costa',
  email: 'marina@empresa.com.br',
};
export const MEMBER: AuthUserView = {
  ...ADMIN,
  id: 'u-member',
  role: 'member',
  name: 'João Lima',
  email: 'joao@empresa.com.br',
};
export const PLATFORM_USER: AuthUserView = {
  id: 'u-platform',
  kind: 'PLATFORM',
  tenantId: null,
  role: 'admin',
  name: 'Equipe FuturaNet',
  email: 'suporte@futuranet.com.br',
};

export const COMPANY_MATRIZ: CompanyView = {
  id: 'c-matriz',
  cnpj: '12345678000195',
  legalName: 'Empresa Exemplo Ltda',
  tradeName: null,
  isHeadOffice: true,
  uf: 'SP',
  city: 'São Paulo',
  registrationStatus: 'ATIVA',
  environment: 2,
  certificateId: 'cert-1',
  initialUltNsu: 0,
  active: true,
};
export const COMPANY_FILIAL: CompanyView = {
  ...COMPANY_MATRIZ,
  id: 'c-filial',
  cnpj: '12345678000276',
  tradeName: 'Santos',
  isHeadOffice: false,
  city: 'Santos',
};

export function makeDocument(o: Partial<DocumentListItem> = {}): DocumentListItem {
  return {
    id: 'doc-1',
    companyId: 'c-matriz',
    companyCnpj: '12345678000195',
    docType: 'PROC_NFE',
    chNFe: VALID_ACCESS_KEY,
    nsu: 42,
    nNF: '482910',
    serie: '1',
    emitCnpj: '98765432000198',
    emitName: 'Distribuidora Sul Ltda',
    dhEmi: '2026-11-28T13:00:00.000Z',
    vNf: '48320.00',
    cSitNfe: 1,
    tpEvento: null,
    xEvento: null,
    source: 'DIST_NSU',
    cienciaStatus: 'REGISTERED',
    createdAt: '2026-11-29T14:38:00.000Z',
    ...o,
  };
}

export function makeDocumentDetail(o: Partial<DocumentDetail> = {}): DocumentDetail {
  return {
    ...makeDocument(),
    schema: 'procNFe_v4.00.xsd',
    emitIe: '110042490114',
    cnpjDest: '12345678000195',
    tpNf: 1,
    nProt: '135261100000001',
    dhRecbto: '2026-11-28T13:00:05.000Z',
    nSeqEvento: null,
    sizeBytes: 8123,
    sha256: 'a'.repeat(64),
    supersededBy: null,
    related: [],
    ...o,
  };
}

export function makeSyncState(o: Partial<SyncStateView> = {}): SyncStateView {
  return {
    companyId: 'c-matriz',
    status: 'ACTIVE',
    pauseReason: null,
    resumeStatus: null,
    localUltNsu: 42,
    maxNsu: 42,
    distNotBefore: null,
    lockedUntil: null,
    backoffUntil: null,
    lastCStat: '137',
    lastXMotivo: 'Nenhum documento localizado',
    lastSuccessAt: '2026-11-29T14:42:00.000Z',
    quota: { used: 3, limit: 18, retryAt: null },
    recovery: { done: 0, total: 0, targetNsu: null },
    initialNsuEditable: false,
    ...o,
  };
}

export function makeCompanyRow(o: Partial<DashboardCompanyRow> = {}): DashboardCompanyRow {
  return {
    companyId: 'c-matriz',
    cnpj: '12345678000195',
    legalName: 'Empresa Exemplo Ltda',
    tradeName: null,
    isHeadOffice: true,
    status: 'ACTIVE',
    pauseReason: null,
    distNotBefore: null,
    lockedUntil: null,
    backoffUntil: null,
    lastSuccessAt: '2026-11-29T14:42:00.000Z',
    recovery: { done: 0, total: 0 },
    ...o,
  };
}

export function makeDashboard(o: Partial<DashboardView> = {}): DashboardView {
  return {
    period: { fromDay: '2026-11-01', toDay: '2026-11-30' },
    kpis: {
      received: { count: 14820, previousCount: 13672, changePct: 8.4 },
      totalValue: { amount: '4285910.00', nfeCount: 9120 },
      recoveryPending: 12,
      sefaz: {
        successRate24h: 0.9998,
        ok24h: 4999,
        total24h: 5000,
        lastCompletedAt: '2026-11-29T14:58:00.000Z',
      },
    },
    daily: [
      { day: '2026-11-01', procNfe: 40, others: 20 },
      { day: '2026-11-02', procNfe: 35, others: 25 },
    ],
    companies: [makeCompanyRow()],
    latestEvents: [
      {
        at: '2026-11-29T14:40:00.000Z',
        companyId: 'c-matriz',
        queryType: 'EVENT_CIENCIA',
        origin: 'CIENCIA',
        cStat: '135',
      },
    ],
    latestDocuments: [makeDocument()],
    sefazHealth: 'OPERATIONAL',
    ...o,
  };
}

export function makeCertificate(o: Partial<CertificateView> = {}): CertificateView {
  return {
    id: 'cert-1',
    holderType: 'PJ',
    cnpjBase: '12345678',
    cpf: null,
    commonName: 'EMPRESA EXEMPLO LTDA:12345678000195',
    serialNumber: '0A1B2C',
    fingerprintSha256: 'b'.repeat(64),
    validFrom: '2025-12-29T15:00:00.000Z',
    validTo: '2026-12-29T15:00:00.000Z',
    companiesCount: 1,
    createdAt: '2025-12-29T15:00:00.000Z',
    ...o,
  };
}

export function makeRecoveryItem(o: Partial<RecoveryItemView> = {}): RecoveryItemView {
  return {
    id: 'r-1',
    nsu: 101,
    status: 'PENDING',
    retryCount: 2,
    nextAttemptAt: '2026-11-29T15:30:00.000Z',
    lastCStat: '108',
    lastXMotivo: 'Serviço Paralisado Momentaneamente',
    documentId: null,
    ...o,
  };
}

export function makeSefazRequest(o: Partial<SefazRequestView> = {}): SefazRequestView {
  return {
    id: 'q-1',
    companyId: 'c-matriz',
    cnpj: '12345678000195',
    service: 'DIST_DFE',
    queryType: 'DIST_NSU',
    origin: 'SCHEDULER',
    requestNsu: 42,
    chNfe: null,
    status: 'COMPLETED',
    cStat: '137',
    xMotivo: 'Nenhum documento localizado',
    ultNsu: 42,
    maxNsu: 42,
    docCount: 0,
    latencyMs: 312,
    startedAt: '2026-11-29T14:42:00.000Z',
    finishedAt: '2026-11-29T14:42:00.312Z',
    errorMessage: null,
    ...o,
  };
}

export function makeNotification(o: Partial<NotificationView> = {}): NotificationView {
  return {
    id: 'n-1',
    kind: 'CERT_EXPIRING_7',
    message: 'O certificado EMPRESA EXEMPLO LTDA vence em 7 dias.',
    companyId: null,
    createdAt: '2026-11-29T11:00:00.000Z',
    readAt: null,
    ...o,
  };
}

export function makeUser(o: Partial<UserView> = {}): UserView {
  return {
    id: 'u-admin',
    name: 'Marina Costa',
    email: 'marina@empresa.com.br',
    role: 'admin',
    disabledAt: null,
    createdAt: '2026-11-01T12:00:00.000Z',
    ...o,
  };
}

export function paged<T>(
  items: T[],
  o: { page?: number; pageSize?: number; total?: number } = {},
): Paged<T> {
  return {
    items,
    page: o.page ?? 1,
    pageSize: o.pageSize ?? 25,
    total: o.total ?? items.length,
  };
}
