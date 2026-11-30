# Gestor de XML (xml-manager) Implementation Plan

> **For agentic workers:** execute this plan **directly in the current session**, task by task, following § "How to execute (cost rules)" at the end of this header. Do not spawn subagents or invoke superpowers execution skills unless the product owner asks. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the first module of the GestorXML platform: multi-tenant NF-e download from SEFAZ (`NFeDistribuicaoDFe`) with strict anti-abuse rules, NSU gap recovery, Ciência da Operação, XML storage/indexing/import/export and a pt-BR web UI.

**Architecture:** TypeScript modular monolith. `server/` (Fastify API + worker process, Drizzle on PostgreSQL 16, which is also the job queue) and `web/` (React 18 SPA). Shared kernel in `server/src/shared/`, the module in `server/src/modules/xml-manager/`. Every SEFAZ call passes through one `SefazGateway` that checks locks and quotas inside a DB transaction before dispatch.

**Tech Stack:** Node 22, TypeScript 5.9 strict, pnpm 10, Fastify 5, Zod 4, Drizzle ORM 0.45 + drizzle-kit, pg, xmlbuilder2, fast-xml-parser, xml-crypto, node-forge, @node-rs/argon2, archiver, yauzl, pino, Vitest 5; React 18, Vite 8, React Router 7, TanStack Query 5, Tailwind 3, Recharts 3, lucide-react, Testing Library. All already installed by the baseline (commit `7e1565b`); **no other dependency may be added** unless a task says so.

**Spec:** `docs/design/xml-manager-design.md` (approved 2026-11-29). Visual reference: `docs/design/painel-referencia.jpg`. Rules: `CLAUDE.md`. Roadmap: `docs/ROADMAP.md`.

## Global Constraints

- Every task obeys `CLAUDE.md` (TDD RED→GREEN→REFACTOR, verification, localization, module boundaries, SEFAZ invariants).
- Anti-abuse scope: per 14-digit CNPJ + environment (= one `companies` row).
- `LOCK_MINUTES` ≥ 65, `WINDOW_MINUTES` ≥ 65, `POINT_QUOTA_PER_HOUR` ≤ 18, `RECOVERY_QUOTA_PER_HOUR` default 15 (must be ≤ `POINT_QUOTA_PER_HOUR` − 3), `MAX_GAP_ENQUEUE` default 5000. Config validation throws on violation.
- NSU on the wire: 15-digit zero-padded string; in code and DB: `number` (Drizzle `bigint({ mode: 'number' })`).
- Request XML: UTF-8, no XML declaration inside `nfeDadosMsg`, no namespace prefixes in the data area, ≤ 10 240 bytes.
- Lock/quota checks happen in `SefazGateway.dispatch` inside a transaction holding `SELECT … FOR UPDATE` on `xm_sync_state`, and the `xm_sefaz_requests` row (`IN_FLIGHT`) is committed **before** the HTTP call.
- All time through the injected `Clock`; tests use `FakeClock`.
- DB naming: tables/columns snake_case; Drizzle TS properties camelCase via `casing: 'snake_case'` on the client and in `drizzle.config.ts`.
- Customer data tables have `tenant_id`; repositories take `tenantId` first; cross-tenant access by id returns 404.
- UI text pt-BR only via `web/src/shared/messages.ts`; server user-facing text via `server/src/shared/i18n/messages.pt-BR.ts`.
- Product name: `PRODUCT_NAME` from `web/src/shared/brand.ts` (`"GestorXML"`).
- CNPJ: v1 handles **numeric** 14-digit CNPJs only (alphanumeric CNPJs issued by Receita Federal from July 2026 are a v1.x item, see `docs/ROADMAP.md`). All CNPJ validation/normalization lives in `server/src/shared/ids/cnpj.ts` and `web/src/shared/ids.ts` so the change stays local.
- Test CNPJ: `TEST_CNPJ = '12345678000195'` (valid check digits). `12345678000190` is **invalid**; never use it.
- No test or script calls real SEFAZ or BrasilAPI; HTTP is always faked.
- Commands: `pnpm --filter @gestorxml/server test -- <path>` (single server test file), `pnpm --filter @gestorxml/web test -- <path>`, `pnpm --filter @gestorxml/server db:generate` (after schema changes), `pnpm db:migrate`, `pnpm verify` (before every commit).
- One commit per task, Conventional Commits in English.

## Review Focus

These five failure modes are the most likely to hurt real users. Each has a pinned test in the task named after it.

1. **Process crash or timeout between dispatch and response** (worker killed mid-HTTP call): the `IN_FLIGHT` row must still count toward the quota, a stale lease must expire and the CNPJ must not be dispatched twice concurrently. Pinned in **M2-T25** (gateway) and **M2-T21** (lease expiry).
2. **SEFAZ responds with 656 but without `ultNSU`, or with `ultNSU ≤ local`**: lock only, enqueue nothing, never move `local_ult_nsu` backwards. Pinned in **M3-T2**.
3. **docZip without `NSU` attribute, or a corrupt docZip** in an otherwise valid batch: the batch is persisted, the bad item is stored as `UNKNOWN`, `ultNSU` still advances. Pinned in **M1-T8** (corrupt docZip), **M1-T9** (docZip without NSU), **M2-T31** (ingestion) and **M2-T33** (end-to-end distNSU).
4. **Same document arriving twice from different sources** (distNSU, then recovery consNSU, then manual import): exactly one row, the `RES_NFE` → `PROC_NFE` link is set, no duplicate ciência. Pinned in **M2-T32** (ingestion) and **M4-T21** (import).
5. **User of tenant A requesting a resource of tenant B by id** (documents, companies, certificates, recovery queue, sync state, XML download, ZIP export): 404 with no data leaked. Pinned in **M4-T8** and in every M4 route task.

---

## File Map

```
server/src/
  app.ts                                  (modify) buildApp(deps) — registers error handler, auth, shared routes, modules
  main-api.ts / main-worker.ts / cli.ts   (modify) wire real dependencies
  shared/
    config/env.ts                         AppConfig + loadConfig()
    clock.ts                              Clock, systemClock
    crypto/secret-box.ts                  AES-256-GCM encrypt/decrypt
    ids/cnpj.ts  ids/access-key.ts  ids/uf.ts
    http/errors.ts                        AppError + error handler plugin
    i18n/messages.pt-BR.ts                server pt-BR catalog + msg()
    events/event-bus.ts                   in-process EventBus
    db/client.ts (modify), db/schema.ts (modify), db/tables/{tenants,users,sessions,tenant-settings,notifications}.ts
    auth/{password.ts, session-service.ts, auth-plugin.ts, routes.ts, users-routes.ts}
    companies/{tables.ts, cnpj-registry.ts, brasilapi-provider.ts, serpro-provider.ts,
               certificate-parser.ts, certificate-service.ts, company-service.ts, routes.ts}
    notifications/{notification-service.ts, routes.ts}
    settings/{settings-service.ts, routes.ts}
    module.ts (modify)                    ModuleDefinition/JobDefinition/ModuleDeps
  modules/xml-manager/
    index.ts (modify)                     module definition + public API
    domain/{nsu.ts, cstat.ts, sync-state.ts, sync-state-machine.ts, quota.ts, gap.ts, backoff.ts, document-types.ts}
    sefaz/{endpoints.ts, soap.ts, dist-request.ts, dist-response.ts, doczip.ts, classify.ts, metadata.ts,
           transport.ts, https-transport.ts, event-request.ts, signer.ts, event-response.ts}
    infra/{tables.ts, sync-state-repo.ts, sefaz-request-repo.ts, document-repo.ts,
           recovery-queue-repo.ts, manifestation-repo.ts, xml-storage.ts}
    application/{sefaz-gateway.ts, ingestion-service.ts, dist-sync-service.ts, gap-recovery-service.ts,
                 ciencia-service.ts, lookup-service.ts, import-service.ts, export-service.ts,
                 dashboard-service.ts, company-sync-admin-service.ts}
    jobs/{scheduler.ts, dist-sync-job.ts, lock-expiry-job.ts, gap-recovery-job.ts, ciencia-job.ts, cert-expiry-job.ts}
    api/{documents-routes.ts, sync-routes.ts, lookup-routes.ts, recovery-routes.ts, sefaz-log-routes.ts,
         import-routes.ts, dashboard-routes.ts}
server/test/
  support/{fake-clock.ts, fake-sefaz-transport.ts, config.ts, db.ts, factories.ts, test-certificate.ts, fixtures.ts, http.ts, sync-state.ts, nfe-docs.ts, xm-harness.ts, recovery-fixtures.ts, registry-fixtures.ts, zip.ts}   # exact contents are defined by the task that creates each file
  fixtures/sefaz/*.xml                    (inner docs are plain XML; helper gzips+base64 them)
  fixtures/certs/test-a1.pfx              generated by script, committed
  unit tests mirror src paths:  test/<same path as src>.test.ts ; integration tests: *.int.test.ts
web/src/
  shared/{brand.ts, messages.ts, api/client.ts, api/types.ts, format.ts, auth/AuthProvider.tsx,
          auth/LoginPage.tsx, layout/AppShell.tsx, layout/Sidebar.tsx, layout/CnpjSelector.tsx,
          layout/Header.tsx, layout/SefazHealthChip.tsx, ui/{Card.tsx, Badge.tsx, Button.tsx, Input.tsx,
          Drawer.tsx, Table.tsx, Toast.tsx, EmptyState.tsx}, selection/CompanySelectionProvider.tsx}
  modules/registry.ts                     module nav groups + routes
  modules/xml-manager/{routes.tsx, nav.ts, api.ts, pages/*.tsx, components/*.tsx}
  shared/pages/{CompaniesPage.tsx, CertificatesPage.tsx, SettingsPage.tsx, UsersPage.tsx}
  router.tsx  main.tsx (modify)  App.tsx (replace)
```

## Shared Contracts

Every task uses these names and types exactly. A task that needs something not listed here declares it in its own **Interfaces** block. Code below defines **types and signatures only**; bodies are written by the task that owns them.

### C1. Kernel (`server/src/shared`)

```ts
// shared/clock.ts
export interface Clock { now(): Date }
export const systemClock: Clock;
// test/support/fake-clock.ts
export class FakeClock implements Clock {
  constructor(start: Date);           // default new Date('2026-11-27T12:00:00.000Z') when omitted
  now(): Date; set(date: Date): void; advanceMs(ms: number): void; advanceMinutes(min: number): void;
}

// shared/config/env.ts
export interface AppConfig {
  databaseUrl: string; testDatabaseUrl: string; port: number;
  encryptionKey: Buffer;               // 32 bytes from APP_ENCRYPTION_KEY (base64)
  xmlStorageDir: string; icpBrasilCaPath: string;
  workerTickMs: number;                // default 5000
  lockMinutes: number;                 // default 65, min 65
  windowMinutes: number;               // default 65, min 65
  pointQuotaPerHour: number;           // default 18, max 18
  recoveryQuotaPerHour: number;        // default 15, max pointQuotaPerHour - 3
  maxGapEnqueue: number;               // default 5000
  sessionIdleHours: number;            // default 12
  companyRegistryProvider: 'brasilapi' | 'serpro';
  sefazUrls: { distProd: string; distHom: string; eventProd: string; eventHom: string };
}
export function loadConfig(env: Record<string, string | undefined>): AppConfig; // throws ConfigError (message lists every invalid key)

// shared/crypto/secret-box.ts
export function parseEncryptionKey(base64: string): Buffer;           // throws unless exactly 32 bytes
export function encryptSecret(plain: Buffer, key: Buffer): Buffer;     // iv(12) || ciphertext || authTag(16)
export function decryptSecret(blob: Buffer, key: Buffer): Buffer;      // throws on tamper

// shared/ids/cnpj.ts
export function normalizeCnpj(input: string): string;     // digits only
export function isValidCnpj(input: string): boolean;       // 14 digits, check digits, rejects all-equal digits
export function formatCnpj(cnpj14: string): string;        // "12.345.678/0001-90"
export function cnpjBase(cnpj14: string): string;          // first 8 digits
// shared/ids/access-key.ts
export function normalizeAccessKey(input: string): string; // digits only
export function isValidAccessKey(input: string): boolean;  // 44 digits + mod-11 DV (weights 2..9 right-to-left; DV 0 when remainder 0 or 1)
// shared/ids/uf.ts
export type Uf = 'AC'|'AL'|'AP'|'AM'|'BA'|'CE'|'DF'|'ES'|'GO'|'MA'|'MT'|'MS'|'MG'|'PA'|'PB'|'PR'|'PE'|'PI'|'RJ'|'RN'|'RS'|'RO'|'RR'|'SC'|'SP'|'SE'|'TO';
export const UF_IBGE_CODES: Record<Uf, number>;            // SP=35, RJ=33, MG=31, ... (IBGE table)
export function isUf(value: string): value is Uf;

// shared/http/errors.ts
export type ErrorCode =
  | 'VALIDATION_FAILED' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT'
  | 'COMPANY_LOCKED' | 'COMPANY_PAUSED' | 'QUOTA_EXCEEDED' | 'INVALID_CERTIFICATE'
  | 'CERTIFICATE_MISMATCH' | 'REGISTRY_UNAVAILABLE' | 'INTERNAL';
export class AppError extends Error {
  constructor(code: ErrorCode, message: string /* pt-BR */, status: number, details?: Record<string, unknown>);
  readonly code: ErrorCode; readonly status: number; readonly details?: Record<string, unknown>;
}
export function registerErrorHandler(app: FastifyInstance): void;   // body: { error: { code, message, details? } }

// shared/i18n/messages.pt-BR.ts
export const serverMessages: Record<string, string>;                // keys English dotted ids
export function msg(key: keyof typeof serverMessages, params?: Record<string, string | number>): string; // "{name}" interpolation

// shared/events/event-bus.ts
export interface DocumentIngestedEvent { type: 'xm.document.ingested'; tenantId: string; companyId: string; documentId: string; docType: DocType; chNFe: string | null }
export interface CompanyChangedEvent { type: 'company.changed'; tenantId: string; companyId: string } // published by shared/companies after create/update/deactivate
export type DomainEvent = DocumentIngestedEvent | CompanyChangedEvent;
// xml-manager never relies on the event alone: the scheduler calls SyncStateRepo.ensureForAllCompanies() every tick
// (insert missing xm_sync_state rows with localUltNsu = companies.initialUltNsu; set DISABLED when company inactive;
//  re-activate DISABLED → ACTIVE when company active again; while no xm_sefaz_requests row exists for the company,
//  copy companies.initialUltNsu into localUltNsu).
export class EventBus { publish(event: DomainEvent): Promise<void>; subscribe<T extends DomainEvent['type']>(type: T, handler: (e: Extract<DomainEvent,{type:T}>) => Promise<void>): void }

// shared/module.ts (replace)
export interface ModuleDeps { db: Database; config: AppConfig; clock: Clock; eventBus: EventBus; logger: Logger /* pino */ }
export interface JobDefinition { name: string; run(deps: ModuleDeps, workerId: string): Promise<void> }
export interface ModuleDefinition { name: string; registerRoutes(app: FastifyInstance, deps: ModuleDeps): Promise<void>; jobs: JobDefinition[] }
// modules/registry.ts keeps: export const modules: readonly ModuleDefinition[]
```

### C2. Auth and tenancy

```ts
// shared/auth/auth-plugin.ts
export type UserKind = 'PLATFORM' | 'CUSTOMER';
export type UserRole = 'admin' | 'member';
export interface AuthUser { id: string; kind: UserKind; tenantId: string | null; role: UserRole; name: string; email: string }
declare module 'fastify' { interface FastifyRequest { user: AuthUser | null } }
export function registerAuth(app: FastifyInstance, deps: ModuleDeps): Promise<void>; // reads cookie "gx_session", sets request.user
export function requireUser(request: FastifyRequest): AuthUser;                        // 401 UNAUTHENTICATED
export function requireCustomer(request: FastifyRequest): { user: AuthUser; tenantId: string }; // 401, or 403 FORBIDDEN for PLATFORM
export function requireAdmin(request: FastifyRequest): { user: AuthUser; tenantId: string };    // + 403 when role !== 'admin'
// shared/auth/password.ts
export function hashPassword(plain: string): Promise<string>; export function verifyPassword(hash: string, plain: string): Promise<boolean>;
// shared/auth/session-service.ts
export const SESSION_COOKIE = 'gx_session';
export class SessionService {
  constructor(db: Database, clock: Clock, config: AppConfig);
  create(userId: string): Promise<{ token: string; expiresAt: Date }>;   // token = 32 random bytes base64url; stores sha256 hex
  resolve(token: string): Promise<AuthUser | null>;                         // slides expiry by sessionIdleHours
  revoke(token: string): Promise<void>;
}
```

### C3. Database tables (Drizzle exports; DB names via snake_case casing)

All tables: `id uuid pk defaultRandom()`, `createdAt timestamptz defaultNow()`, `updatedAt timestamptz` (nullable) unless noted. Columns exactly as design §5 (property = camelCase of the design column). Exports:

| File | Export | DB table | Notes |
|---|---|---|---|
| `shared/db/tables/tenants.ts` | `tenants` | `tenants` | `name text notNull`, `suspendedAt timestamptz` |
| `shared/db/tables/users.ts` | `users` | `users` | `tenantId uuid null fk`, `kind text notNull`, `email text notNull unique`, `passwordHash`, `name`, `role text notNull default 'member'`, `disabledAt` |
| `shared/db/tables/sessions.ts` | `sessions` | `sessions` | `userId fk cascade`, `tokenHash char(64) unique`, `expiresAt` |
| `shared/db/tables/tenant-settings.ts` | `tenantSettings` | `tenant_settings` | pk `tenantId`, `manualCiencia boolean notNull default false` |
| `shared/db/tables/notifications.ts` | `notifications` | `notifications` | design §5.8 (`kind`, `messagePt`, `companyId` null, `readAt`) |
| `shared/companies/tables.ts` | `certificates` | `certificates` | design §5.1 |
| `shared/companies/tables.ts` | `companies` | `companies` | design §5.2 + registry columns: `legalName`, `tradeName`, `registrationStatus`, `registrationStatusDate date`, `openedAt date`, `legalNature`, `companySize`, `simplesOptant boolean`, `meiOptant boolean`, `shareCapital numeric(18,2)`, `isHeadOffice boolean`, `mainCnae text`, `addressLine`, `city`, `uf char(2)`, `zipCode`, `phone`, `email`, `stateRegistration`, `environment smallint`, `certificateId`, `initialUltNsu bigint default 0`, `active boolean default true`; unique `(cnpj, environment)` |
| `shared/companies/tables.ts` | `companyRegistrySnapshots` | `company_registry_snapshots` | `companyId`, `provider text`, `fetchedAt`, `payload jsonb` |
| `modules/xml-manager/infra/tables.ts` | `xmSyncState` | `xm_sync_state` | design §5.3 (+ `resumeStatus`); pk = `companyId` |
| same | `xmSefazRequests` | `xm_sefaz_requests` | design §5.4; index `(companyId, queryType, startedAt)` |
| same | `xmDocuments` | `xm_documents` | design §5.5; partial unique `(companyId, nsu) where nsu is not null`; unique `(companyId, sha256)` |
| same | `xmRecoveryQueue` | `xm_recovery_queue` | design §5.6; unique `(companyId, nsu)` |
| same | `xmManifestations` | `xm_manifestations` | design §5.7; unique `(companyId, chNfe, tpEvento)` |

`shared/db/schema.ts` re-exports the **shared** tables only (`shared/` must never import `modules/`, CLAUDE.md §2.2); module tables live in `modules/*/infra/tables.ts` and drizzle-kit reads both through its `schema` globs (M2-T8). Migrations are generated with `pnpm --filter @gestorxml/server db:generate` and committed.

### C4. xml-manager domain

```ts
// domain/document-types.ts
export type DocType = 'RES_NFE' | 'PROC_NFE' | 'RES_EVENTO' | 'PROC_EVENTO' | 'UNKNOWN';
export type DocSource = 'DIST_NSU' | 'CONS_NSU' | 'CONS_CH_NFE' | 'IMPORT';
export type Environment = 1 | 2;                       // 1 production, 2 homologation
export type QueryType = 'DIST_NSU' | 'CONS_NSU' | 'CONS_CH_NFE' | 'EVENT_CIENCIA';
export type RequestOrigin = 'SCHEDULER' | 'RECOVERY' | 'MANUAL' | 'CIENCIA';

// domain/nsu.ts
export function formatNsu(n: number): string;          // 15-digit zero-padded; throws RangeError if <0, non-integer or > 999_999_999_999_999
export function parseNsu(s: string): number;           // accepts 1..15 digits

// domain/cstat.ts
export type CStatClass = 'DOCS_FOUND' | 'NO_DOCS' | 'IMPROPER_CONSUMPTION' | 'SERVICE_UNAVAILABLE' | 'NSU_AHEAD'
  | 'AUTH_ERROR' | 'REQUEST_INVALID' | 'DOCUMENT_REJECTED' | 'UNKNOWN';
export function classifyDistCStat(cStat: string): CStatClass;
//   138 DOCS_FOUND | 137 NO_DOCS | 656 IMPROPER_CONSUMPTION | 108,109 SERVICE_UNAVAILABLE | 589 NSU_AHEAD
//   280,281,283,284,285,286,472,473,593 AUTH_ERROR | 214,215,225,252,402,404 REQUEST_INVALID
//   217,236,614,615,616,617,618,619,632,640,641,653,654 DOCUMENT_REJECTED | else UNKNOWN
export type EventResultClass = 'REGISTERED' | 'DUPLICATE' | 'AUTH_ERROR' | 'IMPROPER_CONSUMPTION' | 'SERVICE_UNAVAILABLE' | 'REJECTED';
export function classifyEventCStat(cStat: string): EventResultClass; // 135,136 REGISTERED | 573 DUPLICATE | auth list AUTH_ERROR | 656 | 108,109 | else REJECTED

// domain/sync-state.ts
export type SyncStatus = 'ACTIVE' | 'WAITING_WINDOW' | 'LOCKED_656' | 'RECOVERING_GAPS' | 'BACKOFF' | 'PAUSED_AUTH' | 'PAUSED_AUDIT' | 'DISABLED';
export interface SyncState {
  companyId: string; status: SyncStatus; localUltNsu: number; maxNsu: number | null;
  distNotBefore: Date | null; lockedUntil: Date | null; backoffUntil: Date | null; backoffAttempts: number;
  recoveryTargetNsu: number | null; resumeStatus: SyncStatus | null; pauseReason: string | null;
  lastCStat: string | null; lastXMotivo: string | null;
}
export interface SyncConfig { lockMinutes: number; windowMinutes: number; maxGapEnqueue: number }
export type SyncEvent =
  | { kind: 'DIST_RESPONSE'; cStat: string; xMotivo: string; ultNsu: number | null; maxNsu: number | null; docCount: number }
  | { kind: 'POINT_RESPONSE'; queryType: 'CONS_NSU' | 'CONS_CH_NFE'; cStat: string; xMotivo: string }
  | { kind: 'EVENT_RESPONSE'; resultClass: EventResultClass; cStat: string; xMotivo: string }
  | { kind: 'TRANSPORT_ERROR'; message: string }
  | { kind: 'TICK' }                                  // lock/backoff/window expiry evaluation
  | { kind: 'RECOVERY_COMPLETE' }                     // no PENDING items <= recoveryTargetNsu
  | { kind: 'ADMIN_RESUME' } | { kind: 'ADMIN_RESYNC'; ultNsu: number } | { kind: 'ADMIN_ACCEPT_LARGE_GAP' };
export type Effect =
  | { kind: 'ENQUEUE_GAP'; fromNsu: number; toNsu: number }
  | { kind: 'DISCARD_PENDING_UP_TO'; nsu: number }
  | { kind: 'NOTIFY'; notification: NotificationKind; params?: Record<string, string | number> }
  | { kind: 'CONTINUE_DIST' };                         // caller should run the next distNSU cycle immediately
export type NotificationKind = 'CERT_EXPIRING_30' | 'CERT_EXPIRING_15' | 'CERT_EXPIRING_7' | 'CERT_EXPIRED'
  | 'SYNC_PAUSED_AUTH' | 'SYNC_AUDIT_589' | 'SYNC_REQUEST_INVALID' | 'SYNC_GAP_TOO_LARGE' | 'SYNC_MANUAL_RESYNC' | 'SEFAZ_UNAVAILABLE';
export interface TransitionResult { state: SyncState; effects: Effect[] }

// domain/sync-state-machine.ts
export function transition(state: SyncState, event: SyncEvent, now: Date, config: SyncConfig): TransitionResult; // pure

// domain/backoff.ts
export function backoffDelayMs(attempts: number): number;  // min(5 min * 2^attempts, 60 min); attempts>=0
// domain/quota.ts
export interface QuotaDecision { allowed: boolean; used: number; limit: number; retryAt: Date | null }
export function decideQuota(startedAtInWindow: Date[], limit: number, now: Date): QuotaDecision; // window = 60 min rolling; retryAt = oldest + 60 min when blocked
// domain/gap.ts
export type GapPlan = { kind: 'NONE' } | { kind: 'ENQUEUE'; fromNsu: number; toNsu: number } | { kind: 'TOO_LARGE'; fromNsu: number; toNsu: number };
export function planGap(localUltNsu: number, sefazUltNsu: number | null, maxGapEnqueue: number): GapPlan;
```

### C5. xml-manager SEFAZ layer

```ts
// sefaz/dist-request.ts
export type DistQuery = { kind: 'DIST_NSU'; ultNsu: number } | { kind: 'CONS_NSU'; nsu: number } | { kind: 'CONS_CH_NFE'; chNFe: string };
export interface DistRequest { tpAmb: Environment; cUFAutor: number; cnpj: string; query: DistQuery }
export const MAX_REQUEST_BYTES = 10_240;
export function buildDistDFeInt(req: DistRequest): string;     // <distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">…; throws RequestTooLargeError
// sefaz/soap.ts
export const DIST_SOAP_ACTION = 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse';
export const EVENT_SOAP_ACTION = 'http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEvento';
export function wrapDistSoap(distDFeIntXml: string): string;   // SOAP 1.2 envelope (design §6.3)
export function wrapEventSoap(envEventoXml: string): string;   // <nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4">
export function extractSoapResult(soapXml: string, resultLocalName: 'retDistDFeInt' | 'retEnvEvento'): string; // inner XML string; throws SoapFaultError
// sefaz/dist-response.ts
export interface RawDocZip { nsu: number | null; schema: string; base64: string }
export interface RetDistDFeInt { tpAmb: Environment; verAplic: string; cStat: string; xMotivo: string; dhResp: string; ultNsu: number | null; maxNsu: number | null; docs: RawDocZip[] }
export function parseRetDistDFeInt(xml: string): RetDistDFeInt;
// sefaz/doczip.ts
export function decodeDocZip(base64: string): string;          // base64 -> gunzip -> utf8; throws DocZipDecodeError
// sefaz/classify.ts
export function classifySchema(schema: string): DocType;       // resNFe_* RES_NFE, procNFe_* PROC_NFE, resEvento_* RES_EVENTO, procEventoNFe_* PROC_EVENTO
// sefaz/metadata.ts
export interface DocumentMetadata {
  chNFe: string | null; cnpjEmit: string | null; cpfEmit: string | null; emitName: string | null; emitIe: string | null;
  cnpjDest: string | null; dhEmi: Date | null; tpNf: number | null; vNf: string | null /* "1234.56" */; cSitNfe: number | null;
  nProt: string | null; dhRecbto: Date | null; tpEvento: string | null; nSeqEvento: number | null; xEvento: string | null;
  nNf: string | null; serie: string | null;
}
export function extractMetadata(docType: DocType, xml: string, interestedCnpj: string): DocumentMetadata;
// sefaz/transport.ts
export interface SefazCertificate { pfx: Buffer; passphrase: string; fingerprint: string }
export interface SefazHttpRequest { url: string; soapAction: string; body: string; certificate: SefazCertificate; timeoutMs: number }
export interface SefazHttpResponse { status: number; body: string; latencyMs: number }
export interface SefazTransport { post(req: SefazHttpRequest): Promise<SefazHttpResponse> } // throws SefazTransportError on network/timeout
export class SefazTransportError extends Error {}
// sefaz/https-transport.ts
export class HttpsSefazTransport implements SefazTransport { constructor(caBundle: Buffer) }
// sefaz/endpoints.ts
export function sefazUrl(config: AppConfig, service: 'DIST' | 'EVENT', tpAmb: Environment): string;
// sefaz/event-request.ts
export interface CienciaEventInput { tpAmb: Environment; cnpj: string; chNFe: string; dhEvento: string /* YYYY-MM-DDThh:mm:ss-03:00 */ }
export function buildEnvEvento(idLote: string /* 15 digits */, signedEventos: string[]): string;   // ≤ 20 events
export function buildCienciaEvento(input: CienciaEventInput): string;  // unsigned <evento versao="1.00"> with infEvento Id="ID210210{chNFe}01"
export function formatDhEvento(now: Date): string;                       // America/Sao_Paulo offset
// sefaz/signer.ts
export interface SigningKey { privateKeyPem: string; certificatePem: string }
export function pfxToSigningKey(pfx: Buffer, passphrase: string): SigningKey;
export function signEvento(eventoXml: string, key: SigningKey): string;  // enveloped XMLDSig on infEvento (RSA-SHA1, SHA1 digest, C14N)
// sefaz/event-response.ts
export interface RetEvento { cStat: string; xMotivo: string; chNFe: string; tpEvento: string; nSeqEvento: number; nProt: string | null }
export interface RetEnvEvento { cStat: string; xMotivo: string; events: RetEvento[] }
export function parseRetEnvEvento(xml: string): RetEnvEvento;
```

### C6. xml-manager application

```ts
// infra/xml-storage.ts
export interface XmlStorage { put(key: string, xml: string): Promise<void>; get(key: string): Promise<string>; exists(key: string): Promise<boolean> }
export class FsXmlStorage implements XmlStorage { constructor(rootDir: string) }   // atomic write: temp + rename
export function documentStorageKey(p: { tenantId: string; cnpj: string; docType: DocType; dhEmi: Date | null; chNFe: string | null; nsu: number | null; tpEvento: string | null; nSeqEvento: number | null; sha256: string }): string;

// application/sefaz-gateway.ts
export type DispatchRejection =
  | { reason: 'COMPANY_LOCKED'; until: Date } | { reason: 'COMPANY_BACKOFF'; until: Date }
  | { reason: 'COMPANY_PAUSED'; status: SyncStatus } | { reason: 'WINDOW_NOT_OPEN'; until: Date }
  | { reason: 'QUOTA_EXCEEDED'; used: number; limit: number; retryAt: Date } | { reason: 'LEASE_NOT_HELD' };
export interface DispatchInput { tenantId: string; companyId: string; queryType: QueryType; origin: RequestOrigin; workerId?: string; requestNsu?: number; chNFe?: string; body: string /* full SOAP */ ; service: 'DIST' | 'EVENT' }
export type DispatchOutcome =
  | { ok: false; rejection: DispatchRejection }
  | { ok: true; requestId: string; response: SefazHttpResponse }
  | { ok: true; requestId: string; transportError: string };
export class SefazGateway {
  constructor(deps: { db: Database; clock: Clock; config: AppConfig; transport: SefazTransport; certificates: CertificateVault });
  dispatch(input: DispatchInput): Promise<DispatchOutcome>;
  recordResult(requestId: string, r: { cStat: string | null; xMotivo: string | null; ultNsu: number | null; maxNsu: number | null; docCount: number | null; error?: string }): Promise<void>;
}
export interface CertificateVault { forCompany(tenantId: string, companyId: string): Promise<SefazCertificate & SigningKey> } // implemented in shared/companies/certificate-service.ts

// application/ingestion-service.ts
export interface IngestInputDoc { nsu: number | null; schema: string; xml: string | null /* null when decode failed */; rawBase64?: string }
export interface IngestResult { inserted: number; duplicates: number; documentIds: string[]; cienciaEnqueued: number }
export class IngestionService {
  constructor(deps: { db: Database; storage: XmlStorage; clock: Clock; eventBus: EventBus });
  ingest(tx: Database /* caller's transaction */, ctx: { tenantId: string; companyId: string; cnpj: string; source: DocSource }, docs: IngestInputDoc[]): Promise<IngestResult>;
}

// application/dist-sync-service.ts
export class DistSyncService { runForCompany(companyId: string, workerId: string): Promise<{ cycles: number; finalStatus: SyncStatus }> } // max 20 cycles
// application/gap-recovery-service.ts
export class GapRecoveryService { runForCompany(companyId: string, workerId?: string /* when given, renews the dist/recovery lease between items */): Promise<{ processed: number; stoppedBy: 'QUOTA' | 'LOCK' | 'DONE' | 'ERROR' }> }
// application/ciencia-service.ts
export class CienciaService { requestManual(tenantId: string, documentId: string): Promise<'ENQUEUED' | 'ALREADY_REQUESTED' | 'NOT_APPLICABLE'>; sendPendingForCompany(companyId: string): Promise<{ sent: number }> }
// application/lookup-service.ts
export class LookupService { lookupByAccessKey(tenantId: string, companyId: string, chNFe: string): Promise<{ kind: 'FOUND'; documentId: string } | { kind: 'NOT_FOUND'; cStat: string; xMotivo: string }> } // throws AppError COMPANY_LOCKED / QUOTA_EXCEEDED / COMPANY_PAUSED
```

### C7. HTTP API (Zod-validated; JSON camelCase)

All under `/api`. Customer routes call `requireCustomer`/`requireAdmin`. Resource ids not belonging to the session tenant → 404 `NOT_FOUND`.

| Method & path | Auth | Owner task |
|---|---|---|
| `POST /auth/login` `{email,password}` → `{user}` + cookie; `POST /auth/logout`; `GET /auth/me` | public / user | M4 |
| `GET/POST /users`, `PATCH /users/:id` | admin | M4 |
| `GET /notifications`, `POST /notifications/:id/read` | customer | M4 |
| `GET/PATCH /settings` `{manualCiencia}` | customer / admin | M4 |
| `GET /companies`, `POST /companies`, `GET/PATCH /companies/:id`, `POST /companies/lookup {cnpj}` → registry data, `POST /companies/:id/refresh-registry` | customer / admin | M4 |
| `GET /certificates`, `POST /certificates` (multipart file+password), `DELETE /certificates/:id` | customer / admin | M4 |
| `/xml-manager/companies/:id/sync-state` GET; `/actions/resume`, `/actions/resync {ultNsu}`, `/actions/accept-large-gap` POST | customer / admin | M4 |
| `/xml-manager/companies/:id/recovery-queue` GET `?status&page` | customer | M4 |
| `/xml-manager/companies/:id/lookups/access-key` POST `{chNFe}` | customer | M4 |
| `/xml-manager/sefaz-requests` GET `?companyId&queryType&cStat&from&to&page` | customer | M4 |
| `/xml-manager/documents` GET (filters design §8), `/documents/:id` GET, `/documents/:id/xml` GET, `/documents/export` POST, `/documents/:id/ciencia` POST | customer | M4 |
| `/xml-manager/imports` POST multipart | customer | M4 |
| `/xml-manager/dashboard` GET `?companyId&from&to` | customer | M4 |

Paged responses: `{ items: T[], page: number, pageSize: number, total: number }` (default pageSize 25, max 100).

### C8. Web contracts

```ts
// web/src/shared/api/client.ts
export class ApiError extends Error { code: string; status: number; details?: Record<string, unknown> }  // message = server pt-BR message
export function apiGet<T>(path: string, query?: Record<string, string | number | undefined>): Promise<T>;
export function apiSend<T>(method: 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T>;
export function apiUpload<T>(path: string, form: FormData): Promise<T>;
// web/src/shared/api/types.ts — TS mirrors of every C7 response (DocumentListItem, DocumentDetail, SyncStateView, DashboardView, CompanyView, CertificateView, RecoveryItemView, SefazRequestView, NotificationView, Paged<T>)
// web/src/shared/format.ts
export function formatCnpj(c: string): string; export function formatMoney(v: string | number): string /* R$ 1.234,56 */;
export function formatDateTime(iso: string): string /* dd/MM/yyyy HH:mm America/Sao_Paulo */; export function formatNsu(n: number): string;
export function formatCountdown(ms: number): string /* mm:ss or h:mm:ss */;
// web/src/modules/registry.ts
export interface NavItem { id: string; labelKey: MessageKey; path: string; badge?: 'recoveryCount' | 'sefazHealth' }
export interface NavGroup { id: string; labelKey: MessageKey; icon: LucideIcon; items: NavItem[] }
export interface WebModule { id: string; navGroup: NavGroup; routes: RouteObject[] }
export const webModules: WebModule[];
```

---

## How to execute (cost rules)

The plan is split to keep each session small. **Never load the whole plan.** For every session:

1. Read `CLAUDE.md`, then **this header** (down to the end of "Shared Contracts"), then **only the milestone file you are executing** (`docs/plans/milestones/M<N>.md`). Never open the other milestone files; earlier work is in the repository.
2. Run `pnpm db:up:local` (no Docker) or `pnpm db:up` first; the database must be running for integration tests.
3. Execute the tasks **in order**, one commit per task. After each task, `pnpm verify` must be green; print only the summary lines (tests passed, errors), not full logs. Do not re-read files you just wrote.
4. **Models:** each milestone file has a table with a suggested model per task. `haiku` = mechanical task (pure functions, parsers, builders, tables, simple routes, UI components). `sonnet` = risky task (concurrency, transactions, state machine, crypto/ASN.1/XMLDSig, SQL aggregation, wiring). Switch with `/model` only when the next task needs a different model.
5. **Escalation rule:** if a task still fails after **2 attempts** (same test red, or lint/typecheck loops), stop retrying: record the failure in the commit message of a WIP note or the report, switch that task to `sonnet`, and continue. Never weaken, skip or delete a test to get green.
6. **Stop** at the end of each milestone: report (tasks done, tests passed, anything skipped), and wait for the product owner. Use `/clear` before starting the next milestone.
7. A review by the most capable model is recommended **once, after Milestone 3** (anti-abuse core), before Milestones 4–5.

### Milestones

| Milestone | Tasks | haiku | sonnet | Scope |
|---|---|---|---|---|
| [M1](milestones/M1.md) | 32 | 29 | 3 | Kernel basics and SEFAZ core (pure, no DB) |
| [M2](milestones/M2.md) | 39 | 14 | 25 | Persistence, sync state machine, anti-abuse gateway, ingestion, distNSU sync and ciência worker |
| [M3](milestones/M3.md) | 14 | 5 | 9 | NSU Gap Recovery Queue |
| [M4](milestones/M4.md) | 40 | 24 | 16 | Auth, tenancy, companies/certificates, XML storage APIs, import/export, dashboard, wiring |
| [M5](milestones/M5.md) | 39 | 37 | 2 | pt-BR web UI |
| **Total** | 164 | 109 | 55 | |

Recommended order and early stop points: **M1 → M2 → M3** give a working, safe SEFAZ synchronizer (test it against homologation with a real certificate); **M4** adds the APIs; **M5** adds the UI and packaging.
