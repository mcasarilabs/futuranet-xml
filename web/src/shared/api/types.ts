export type UserKind = 'PLATFORM' | 'CUSTOMER';
export type UserRole = 'admin' | 'member';
export interface AuthUserView {
  id: string;
  kind: UserKind;
  tenantId: string | null;
  role: UserRole;
  name: string;
  email: string;
}
/** GET /auth/me, POST /auth/login */
export interface MeResponse {
  user: AuthUserView;
}
/** Unpaged lists: /companies, /certificates, /users. */
export interface ListResponse<T> {
  items: T[];
}
export interface Paged<T> extends ListResponse<T> {
  page: number;
  pageSize: number;
  total: number;
}
/** GET /notifications. */
export interface NotificationsResponse extends Paged<NotificationView> {
  unreadCount: number;
}
export interface ApiErrorBody {
  error: { code: string; message: string; details?: Record<string, unknown> };
}

export type Environment = 1 | 2;
export type DocType = 'RES_NFE' | 'PROC_NFE' | 'RES_EVENTO' | 'PROC_EVENTO' | 'UNKNOWN';
export type DocSource = 'DIST_NSU' | 'CONS_NSU' | 'CONS_CH_NFE' | 'IMPORT';
export type QueryType = 'DIST_NSU' | 'CONS_NSU' | 'CONS_CH_NFE' | 'EVENT_CIENCIA';
export type RequestOrigin = 'SCHEDULER' | 'RECOVERY' | 'MANUAL' | 'CIENCIA';
export type SyncStatus =
  | 'ACTIVE'
  | 'WAITING_WINDOW'
  | 'LOCKED_656'
  | 'RECOVERING_GAPS'
  | 'BACKOFF'
  | 'PAUSED_AUTH'
  | 'PAUSED_AUDIT'
  | 'DISABLED';
export type CienciaStatus = 'PENDING' | 'SENT' | 'REGISTERED' | 'DUPLICATE' | 'REJECTED' | 'FAILED';
export type RecoveryStatus = 'PENDING' | 'RECOVERED' | 'NOT_FOUND_DISCARDED' | 'FAILED';
export type SefazRequestStatus = 'IN_FLIGHT' | 'COMPLETED' | 'TRANSPORT_ERROR';
export type SefazHealth = 'OPERATIONAL' | 'UNSTABLE' | 'UNAVAILABLE';

export interface CompanyView {
  id: string;
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  isHeadOffice: boolean;
  uf: string;
  city: string | null;
  registrationStatus: string | null;
  environment: Environment;
  certificateId: string;
  initialUltNsu: number;
  active: boolean;
}
/** POST /companies/lookup */
export interface CompanyRegistryData {
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  registrationStatus: string | null;
  registrationStatusDate: string | null;
  openedAt: string | null;
  legalNature: string | null;
  companySize: string | null;
  shareCapital: string | null;
  isHeadOffice: boolean | null;
  simplesOptant: boolean | null;
  meiOptant: boolean | null;
  mainCnae: { code: string; description: string } | null;
  secondaryCnaes: { code: string; description: string }[];
  address: {
    street: string | null;
    number: string | null;
    complement: string | null;
    district: string | null;
    city: string | null;
    uf: string | null;
    zipCode: string | null;
  };
  phone: string | null;
  email: string | null;
  partners: { name: string; role: string }[];
}
export interface CreateCompanyRequest {
  cnpj: string;
  environment: Environment;
  certificateId: string;
  initialUltNsu: number;
  legalName: string;
  tradeName: string | null;
  uf: string;
}
export interface CertificateView {
  id: string;
  holderType: 'PJ' | 'PF';
  cnpjBase: string | null;
  cpf: string | null;
  commonName: string;
  serialNumber: string;
  fingerprintSha256: string;
  validFrom: string;
  validTo: string;
  companiesCount: number;
  createdAt: string;
}
/** GET /xml-manager/companies/:id/sync-state */
export interface SyncStateView {
  companyId: string;
  status: SyncStatus;
  pauseReason: string | null;
  resumeStatus: SyncStatus | null;
  localUltNsu: number;
  maxNsu: number | null;
  distNotBefore: string | null;
  lockedUntil: string | null;
  backoffUntil: string | null;
  lastCStat: string | null;
  lastXMotivo: string | null;
  lastSuccessAt: string | null;
  quota: { used: number; limit: number; retryAt?: string | null };
  recovery: { done: number; total: number; targetNsu: number | null };
  initialNsuEditable: boolean;
}
export type SyncActionKind = 'resume' | 'resync' | 'accept-large-gap';
export interface DocumentListItem {
  id: string;
  companyId: string;
  companyCnpj: string;
  docType: DocType;
  chNFe: string | null;
  nsu: number | null;
  nNF: string | null;
  serie: string | null;
  /** Emitter CNPJ (14 digits) or CPF (11 digits). */
  emitCnpj: string | null;
  emitName: string | null;
  dhEmi: string | null;
  vNf: string | null;
  cSitNfe: number | null;
  tpEvento: string | null;
  xEvento: string | null;
  source: DocSource;
  cienciaStatus: CienciaStatus | null;
  createdAt: string;
}
export interface DocumentDetail extends DocumentListItem {
  schema: string;
  emitIe: string | null;
  cnpjDest: string | null;
  tpNf: number | null;
  nProt: string | null;
  dhRecbto: string | null;
  nSeqEvento: number | null;
  sha256: string;
  sizeBytes: number;
  supersededBy: string | null;
  related: DocumentListItem[];
}
export interface CienciaRequestResult {
  status: 'ENQUEUED' | 'ALREADY_REQUESTED';
}
export type AccessKeyLookupResult =
  { status: 'FOUND'; documentId: string } | { status: 'NOT_FOUND'; cStat: string; message: string };
export interface RecoveryItemView {
  id: string;
  nsu: number;
  status: RecoveryStatus;
  retryCount: number;
  nextAttemptAt: string | null;
  lastCStat: string | null;
  lastXMotivo: string | null;
  documentId: string | null;
}
export interface RecoverySummary {
  pending: number;
  recovered: number;
  notFoundDiscarded: number;
  failed: number;
  targetNsu: number | null;
}
export interface RecoveryQueueView extends Paged<RecoveryItemView> {
  summary: RecoverySummary;
}
export interface SefazRequestView {
  id: string;
  companyId: string;
  cnpj: string;
  service: 'DIST_DFE' | 'RECEPCAO_EVENTO';
  queryType: QueryType;
  origin: RequestOrigin;
  requestNsu: number | null;
  chNfe: string | null;
  status: SefazRequestStatus;
  cStat: string | null;
  xMotivo: string | null;
  ultNsu: number | null;
  maxNsu: number | null;
  docCount: number | null;
  latencyMs: number | null;
  startedAt: string;
  finishedAt: string | null;
  errorMessage: string | null;
}
export interface NotificationView {
  id: string;
  kind: string;
  message: string;
  companyId: string | null;
  createdAt: string;
  readAt: string | null;
}
export interface SettingsView {
  manualCiencia: boolean;
}
export interface UserView {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  disabledAt: string | null;
  createdAt: string;
}
export interface CreateUserRequest {
  name: string;
  email: string;
  role: UserRole;
  password: string;
}
export interface ImportSkip {
  fileName: string;
  reason: 'INVALID_XML' | 'UNSUPPORTED_TYPE' | 'NOT_XML' | 'INVALID_ZIP';
  /** pt-BR. */
  message: string;
}
export interface ImportResult {
  imported: number;
  duplicates: number;
  skipped: ImportSkip[];
}
/** GET /xml-manager/dashboard */
export interface DailyPoint {
  day: string;
  procNfe: number;
  others: number;
}
export interface DashboardKpis {
  received: { count: number; previousCount: number; changePct: number | null };
  totalValue: { amount: string; nfeCount: number };
  recoveryPending: number;
  sefaz: {
    successRate24h: number | null;
    ok24h: number;
    total24h: number;
    lastCompletedAt: string | null;
  };
}
export interface DashboardCompanyRow {
  companyId: string;
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  isHeadOffice: boolean;
  status: SyncStatus;
  pauseReason: string | null;
  lockedUntil: string | null;
  backoffUntil: string | null;
  distNotBefore: string | null;
  lastSuccessAt: string | null;
  recovery: { done: number; total: number };
}
export interface DashboardEvent {
  at: string;
  companyId: string;
  queryType: QueryType;
  origin: RequestOrigin;
  cStat: string | null;
}
export interface DashboardView {
  period: { fromDay: string; toDay: string };
  kpis: DashboardKpis;
  daily: DailyPoint[];
  companies: DashboardCompanyRow[];
  latestEvents: DashboardEvent[];
  latestDocuments: DocumentListItem[];
  sefazHealth?: SefazHealth | null;
}
