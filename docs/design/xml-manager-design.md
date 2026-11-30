# Gestor de XML — Design Document

- **Status:** Approved by product owner (2026-11-29)
- **Date:** 2026-11-27
- **Module:** `xml-manager` (first module of the FuturaNet fiscal platform)
- **Normative source:** SEFAZ NT 2014.002 v1.21 (`NFeDistribuicaoDFe`) + NT for `NFeRecepcaoEvento` (Manifestação do Destinatário). Where this document and the NT disagree, the NT wins and this document must be corrected.

---

## 1. Intent and why

FuturaNet is building a **multi-tenant product sold to companies** (not to accounting firms). Each customer company registers its own CNPJs (head office and branches) and its ICP-Brasil A1 certificate. The product automatically downloads, from SEFAZ's Ambiente Nacional, every NF-e and NF-e event addressed to those CNPJs, stores the XMLs, indexes them, and exposes them through a Brazilian Portuguese web UI.

FuturaNet itself is the first customer. Its CNPJ is currently synchronized by another system; the initial `ultNSU` will be copied from that system so the first run has no large backlog.

The core value is **never losing a document and never getting the CNPJ blocked by SEFAZ**. SEFAZ punishes improper consumption (`cStat=656`) with a 1-hour block that restarts if any request is sent during the block. The anti-abuse rules in §6 are therefore the heart of the module, not a detail.

This phase (design, guardrails, roadmap, scaffold, plan) is produced by a high-capability model. Implementation will be executed task-by-task by a cheaper model. Every decision that affects behavior is fixed here so the executor never has to make an architectural choice.

## 2. Goals, non-goals, anti-goals

### Goals (v1)
1. Continuous `distNSU` synchronization per 14-digit CNPJ, strictly obeying §6.
2. **Ciência da Operação** (event `210210`) so the full XML (`procNFe`) is delivered in later sync cycles. A tenant-level setting **"Ciência manual"** (default **off**): when off, ciência is sent automatically for every new `resNFe`; when on, nothing is sent automatically and users click **"Dar ciência"** per note. The per-note button is available in both modes while ciência is pending.
3. NSU Gap Recovery Queue via `consNSU` after `cStat=656` (§7).
4. Manual `consChNFe` lookup by 44-digit access key.
5. Company, certificate (A1 `.pfx`/`.p12`), tenant and user management.
6. XML storage + metadata index + XML Explorer with single download and batch ZIP export.
6a. **XML import**: users upload `.xml` files or a `.zip` (e.g., from another system); files are parsed, classified, indexed and stored with `source = 'IMPORT'` without calling SEFAZ. Import never changes `local_ult_nsu`. Accepted: `procNFe`, `nfeProc`, `resNFe`, `resEvento`, `procEventoNFe`; anything else is reported as skipped. Duplicates (same `sha256`, or same `ch_nfe`+doc type+event) are skipped and counted.
7. Dashboard/queue monitor and SEFAZ audit log in `pt-BR`.
8. Runs identically on a developer machine and on a single VM via Docker Compose.
9. Modular Monolith: future modules plug in without refactoring the core.

### Non-goals (v1)
- Other modules (NF-e emission, ERP, accounting export). Only extension hooks (§3.4).
- Other manifestation events (Confirmação `210200`, Desconhecimento `210220`, Operação não Realizada `210240`). The event-sending code must be generic enough to add them later (see Roadmap).
- Bulk historical recovery by importing access-key lists (`consChNFe` queue). Roadmap item. (Importing XML *files* is in scope, see goal 6a.)
- CT-e, MDF-e, NFS-e, NFC-e.
- Alphanumeric CNPJs (Receita Federal, from July 2026). v1 validates and stores numeric CNPJs only; see Roadmap.
- Self-service sign-up, billing, plans. Tenants are created by a platform admin via CLI.
- Email/WhatsApp notifications. v1 alerts are in-app only.
- Languages other than `pt-BR` in the UI. No i18n framework; one message catalog.
- Horizontal scaling beyond one VM (the design must be *correct* with multiple workers, but only one is deployed).

### Anti-goals (failure even if it "works")
- Any outbound SEFAZ request for a CNPJ while it is blocked (`locked_until > now`), or a `distNSU` before its 1-hour window, or a 19th point query in a rolling hour.
- Two concurrent `distNSU` requests for the same CNPJ.
- A tenant seeing another tenant's data.
- Certificate or its password stored or logged in plaintext.
- Losing a document SEFAZ delivered (e.g., committing `ultNSU` before the batch documents are persisted).
- English text in the UI, or Portuguese identifiers in code/DB.

## 3. Architecture

### 3.1 Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| **A. TypeScript end-to-end; PostgreSQL as DB *and* job queue; React SPA** | Smaller Brazilian fiscal ecosystem in Node (we build SOAP/XMLDSig on generic, well-tested libs). One language, two runtime services, anti-abuse locks live in the same DB transaction as CNPJ state. | **Chosen** by the product owner. |
| B. Python backend + React + Redis/Celery queue | Good XML/signature libs, but two languages, an extra service, and lock state (Redis) split from CNPJ state (Postgres) — a source of divergence exactly where errors cause SEFAZ blocks. | Rejected. |
| C. Java/.NET | Most mature NF-e libraries, but heavier to run locally, slower to build, more verbose plan for the executor model. | Rejected. |

### 3.2 Technology stack (fixed)

| Concern | Choice |
|---|---|
| Runtime | Node.js 22 LTS, TypeScript 5 `strict: true` |
| Package manager | pnpm workspaces |
| HTTP API | Fastify 5 + `@fastify/cookie` + Zod (`fastify-type-provider-zod`) |
| DB | PostgreSQL 16 |
| DB access / migrations | Drizzle ORM + drizzle-kit (SQL migrations committed under `server/drizzle/`) |
| Job execution | Custom DB-backed scheduler (`SELECT … FOR UPDATE SKIP LOCKED` + leases). **No Redis, no pg-boss.** |
| XML build/parse | `xmlbuilder2` (build), `fast-xml-parser` (parse) |
| XML signature | `xml-crypto` (RSA-SHA1, C14N `http://www.w3.org/TR/2001/REC-xml-c14n-20010315`, enveloped) |
| PFX parsing | `node-forge` (metadata, key/cert extraction for signing) |
| mTLS | `node:https` `Agent` with `pfx` + `passphrase` + ICP-Brasil CA bundle |
| Gzip/Base64 | `node:zlib`, `Buffer` |
| Crypto at rest | `node:crypto` AES-256-GCM |
| Password hashing | `@node-rs/argon2` (argon2id) |
| ZIP export | `archiver` (streamed) |
| Logging | `pino` (JSON). Never log PFX bytes, passwords, session tokens. |
| Frontend | React 18, Vite, React Router, TanStack Query, Tailwind CSS, shadcn/ui, Recharts (charts), lucide-react (icons) |
| Tests | Vitest (server + web), real PostgreSQL for integration tests (Docker Compose `db-test` service), Testing Library for web |
| Lint/format | ESLint (typescript-eslint, `import/no-restricted-paths`), Prettier |
| Runtime packaging | Docker Compose: `db` (Postgres), `app` (API + serves built web), `worker` (same image, different entrypoint) |

### 3.3 Repository layout

```
/
├─ CLAUDE.md
├─ docker-compose.yml            # db, db-test, app, worker
├─ package.json / pnpm-workspace.yaml
├─ docs/
│  ├─ design/xml-manager-design.md
│  ├─ plans/xml-manager-plan.md
│  └─ ROADMAP.md
├─ server/
│  ├─ drizzle/                   # generated SQL migrations (committed)
│  ├─ src/
│  │  ├─ main-api.ts             # Fastify bootstrap
│  │  ├─ main-worker.ts          # worker loop bootstrap
│  │  ├─ cli.ts                  # create-tenant, create-user, etc.
│  │  ├─ shared/                 # kernel: config, db, clock, crypto, auth, tenancy, http errors, module registry
│  │  └─ modules/
│  │     └─ xml-manager/
│  │        ├─ index.ts          # the ONLY public entry of the module (ModuleDefinition)
│  │        ├─ domain/           # pure logic: state machine, NSU math, cStat classification, quota math. No I/O.
│  │        ├─ sefaz/            # SOAP envelopes, request builders, response parsers, transport, signer
│  │        ├─ application/      # use cases / services orchestrating domain + infra
│  │        ├─ infra/            # Drizzle schema + repositories, xml storage
│  │        ├─ jobs/             # worker job handlers (dist-sync, gap-recovery, ciencia, cert-expiry)
│  │        └─ api/              # Fastify routes (registered via ModuleDefinition)
│  └─ test/
│     └─ fixtures/sefaz/         # mocked retDistDFeInt / retEnvEvento XML payloads
└─ web/
   └─ src/
      ├─ shared/                 # layout, api client, auth, pt-BR message catalog (messages.ts)
      └─ modules/xml-manager/    # pages and components of this module
```

### 3.4 Modular monolith rules

- A module is a folder under `server/src/modules/<name>/` (and `web/src/modules/<name>/`) exporting a `ModuleDefinition` from `index.ts`:
  ```ts
  export interface ModuleDefinition {
    name: string;                                   // kebab-case, e.g. "xml-manager"
    registerRoutes(app: FastifyInstance): Promise<void>;   // mounted under /api/<name>
    jobs: JobDefinition[];                          // picked up by main-worker
    dbSchema: Record<string, unknown>;              // Drizzle tables, merged for migrations
  }
  ```
- `shared/` never imports from `modules/`. A module never imports another module's internals; cross-module use goes only through the other module's `index.ts` public API. Enforced by ESLint `import/no-restricted-paths`.
- Each module owns its tables, prefixed by a module code: `xm_` for xml-manager. Shared tables have no prefix (`tenants`, `users`, `sessions`, `notifications`).
- Every module table that holds customer data has `tenant_id uuid not null` and every repository method takes `tenantId` as its first argument. Worker code that crosses tenants (scheduler) is the only exception and is confined to `jobs/`.
- Extension hooks offered to future modules (stable public API of `xml-manager/index.ts`):
  - `findDocumentsByAccessKey(tenantId, chNFe)` and `getDocumentXml(tenantId, documentId)`.
  - Domain event `xm.document.ingested` published on an in-process `EventBus` (shared kernel) with `{ tenantId, companyId, documentId, docType, chNFe }`.
  - `getCertificateSigner(tenantId, companyId)` (for future emission/manifestation modules).

### 3.5 Processes

- **api**: Fastify, serves `/api/*` and the built SPA. Never calls SEFAZ except the manual `consChNFe` endpoint, which goes through the same `SefazGateway` (§6.6).
- **worker**: one loop, ticks every 5 s (configurable). Each tick runs each job type's `claim → execute → release` cycle. Safe to run N workers (all claims use `FOR UPDATE SKIP LOCKED` + leases), but v1 deploys one.
- All times are UTC in DB (`timestamptz`). All code reads time from an injected `Clock` (`now(): Date`) so tests use a fake clock. The VM must run NTP (documented in deployment notes).

## 4. Tenancy, users, security

### 4.0 Two kinds of users (non-negotiable separation)
- **Platform users** (FuturaNet, the vendor): manage customers ("clientes"), see the health of every customer CNPJ (status, locks, certificate expiry, queue size). By default they see **metadata only, never document content**; any future "support access" to a customer's documents must be an explicit, audited action. The platform admin console is **out of scope for v1 UI** (Roadmap M6), but the data model and authorization layer distinguish the two user kinds from day one; v1 platform operations are CLI commands.
- **Customer users** (the company using the product): belong to exactly one tenant and see **only their tenant's CNPJs** (a customer may have several CNPJs, e.g. head office + branches). They never see, nor can infer the existence of, other tenants. Isolation is enforced server-side (every query scoped by `tenant_id` taken from the session, never from the request) and covered by tests that attempt cross-tenant access by id.
- `users.kind` = `PLATFORM` | `CUSTOMER`; `PLATFORM` users have `tenant_id = null`. Same login screen; after login each kind is routed to its own area.

- `tenants(id, name, created_at)`. Created via `pnpm cli create-tenant --name`.
- `users(id, tenant_id, email unique, password_hash, name, role, created_at, disabled_at)`; roles: `admin` (manages companies, certificates, users) and `member` (read, manual lookup, download). First admin via `pnpm cli create-user --tenant --email --role admin`.
- Auth: email + password → opaque session token (32 random bytes), stored hashed (SHA-256) in `sessions(id, user_id, token_hash, expires_at)`, sent as `HttpOnly; Secure; SameSite=Lax` cookie. Sessions expire after 12 h idle. CSRF: `SameSite=Lax` + require `Content-Type: application/json` on mutating routes.
- Login rate-limited (5 failures / 15 min per email+IP) via `@fastify/rate-limit`.
- A tenant may own many CNPJs. **A CNPJ (14 digits) + environment can belong to only one tenant globally** (unique index). Two tenants polling the same CNPJ would produce `656` for each other.
- Secrets: `APP_ENCRYPTION_KEY` (32 bytes, base64) from env. PFX bytes and PFX password are each encrypted with AES-256-GCM, random 12-byte IV, stored as `bytea` `iv || ciphertext || authTag`. Key rotation is a roadmap item; store `key_version smallint` now.
- Decrypted PFX lives only in memory, inside the transport/signer, never in logs or API responses.

## 5. Data model (xml-manager)

All tables: `id uuid pk default gen_random_uuid()`, `created_at timestamptz default now()`, `updated_at timestamptz`. NSUs are stored as `bigint` and formatted to 15-digit zero-padded strings only at the SEFAZ boundary (`formatNsu(n) = n.toString().padStart(15,'0')`).

### 5.1 `certificates` (shared)
| column | type | notes |
|---|---|---|
| tenant_id | uuid | |
| holder_type | text | `PJ` \| `PF` |
| cnpj_base | char(8) null | for PJ: first 8 digits of the CNPJ in the cert (ICP-Brasil OID `2.16.76.1.3.3`) |
| cpf | char(11) null | for PF (OID `2.16.76.1.3.1`, digits 9–19). Parsed and shown only; PF certificates cannot be linked to companies in v1. |
| common_name | text | subject CN |
| serial_number | text | |
| fingerprint_sha256 | char(64) | unique per tenant |
| valid_from / valid_to | timestamptz | |
| pfx_encrypted | bytea | |
| password_encrypted | bytea | |
| key_version | smallint | |

Upload validates: file opens with the password, contains a private key, is not expired, has CNPJ or CPF OID. Errors in `pt-BR`.

### 5.2 `companies` (shared kernel, used by all modules — not owned by xml-manager)

Companies and certificates live in a shared `companies` area (`server/src/shared/companies/` or a `core` module) because future modules (emission, ERP) need them. xml-manager references them by id. Tables are therefore `companies` and `certificates` (no `xm_` prefix); §5.1 below describes `certificates`.

**Receita Federal lookup:** when a user types a CNPJ, `CompanyRegistryProvider.lookup(cnpj)` fills: razão social, nome fantasia, situação cadastral (+ data), data de abertura, natureza jurídica, porte, capital social, matriz/filial, Simples/MEI, CNAE principal, CNAEs secundários, endereço, telefone/e-mail, QSA (sócios). Stored in `company_registry_snapshots(company_id, provider, fetched_at, payload jsonb)` plus denormalized columns on `companies`. Providers behind the interface: **v1 = BrasilAPI** (free, monthly open data, rate-limited; cache 24 h; tolerate outage — the form still allows manual entry); **later = Serpro Consulta CNPJ** (official, paid, real time), switched by config `COMPANY_REGISTRY_PROVIDER`. Inscrição estadual comes from SEFAZ `CadConsultaCadastro4` using the company's A1 certificate (per-UF endpoint; UFs not supporting it → field left for manual entry). "Atualizar dados" re-fetches on demand.

Original xml-manager columns:
| column | type | notes |
|---|---|---|
| tenant_id | uuid | |
| cnpj | char(14) | digits only, check-digit validated |
| legal_name | text | Razão Social |
| uf | char(2) | used for `cUFAutor` (IBGE code mapped in code) |
| environment | smallint | `1` production, `2` homologation |
| certificate_id | uuid fk | must be a PJ cert with `cnpj_base == cnpj[0:8]` (prevents `593`). PF certificates / CPF interested parties are out of scope for v1 (Roadmap). |
| initial_ult_nsu | bigint | default 0 |
| — | — | (ciência mode is tenant-level: `tenant_settings.manual_ciencia boolean default false`) |
| active | boolean | default true |

Unique `(cnpj, environment)` **globally**.

### 5.3 `xm_sync_state` (1:1 with company; the state machine row)
| column | type | notes |
|---|---|---|
| company_id | uuid pk/fk | |
| status | text | see §6.1 |
| local_ult_nsu | bigint | last NSU fully persisted locally |
| max_nsu | bigint null | last `maxNSU` seen |
| dist_not_before | timestamptz null | Rule 1 window (distNSU only) |
| locked_until | timestamptz null | Rule 3 block (ALL services) |
| backoff_until | timestamptz null | 108/109/network backoff (ALL services) |
| backoff_attempts | int | |
| recovery_target_nsu | bigint null | §7 |
| lease_owner | text null | worker id holding the dist/recovery lease |
| lease_until | timestamptz null | lease expiry (90 s) |
| last_cstat / last_xmotivo | text null | |
| last_success_at | timestamptz null | |
| pause_reason | text null | machine code, e.g. `CERT_ERROR_593`, `REQUEST_INVALID_404`, `AUDIT_589`, `GAP_TOO_LARGE` |
| resume_status | text null | status to return to when `BACKOFF` ends (e.g. `RECOVERING_GAPS`) |

### 5.4 `xm_sefaz_requests` (outbound request log = audit + quota ledger)
| column | type | notes |
|---|---|---|
| tenant_id, company_id | uuid | |
| service | text | `DIST_DFE` \| `RECEPCAO_EVENTO` |
| query_type | text | `DIST_NSU` \| `CONS_NSU` \| `CONS_CH_NFE` \| `EVENT_CIENCIA` |
| origin | text | `SCHEDULER` \| `RECOVERY` \| `MANUAL` \| `CIENCIA` |
| request_nsu | bigint null | `ultNSU` or `NSU` sent |
| ch_nfe | char(44) null | |
| status | text | `IN_FLIGHT` \| `COMPLETED` \| `TRANSPORT_ERROR` |
| c_stat, x_motivo | text null | |
| ult_nsu, max_nsu | bigint null | from response |
| doc_count | int null | |
| latency_ms | int null | |
| started_at | timestamptz | indexed `(company_id, query_type, started_at)` |
| finished_at | timestamptz null | |
| error_message | text null | |

Point-query quota (Rule 4) is computed from this table: rows with `query_type in (CONS_NSU, CONS_CH_NFE)` and `started_at > now − 60 min`, **any status** (a transport error still may have reached SEFAZ).

### 5.5 `xm_documents`
| column | type | notes |
|---|---|---|
| tenant_id, company_id | uuid | company = interested party |
| nsu | bigint null | from `docZip@NSU` (optional since NT v1.15) |
| schema | text | raw schema attribute, e.g. `resNFe_v1.01.xsd` |
| doc_type | text | `RES_NFE` \| `PROC_NFE` \| `RES_EVENTO` \| `PROC_EVENTO` \| `UNKNOWN` |
| ch_nfe | char(44) null | |
| cnpj_emit / cpf_emit | text null | |
| emit_name | text null | `xNome` |
| emit_ie | text null | |
| cnpj_dest | text null | for `RES_NFE` = company CNPJ |
| dh_emi | timestamptz null | |
| tp_nf | smallint null | |
| v_nf | numeric(15,2) null | |
| c_sit_nfe | smallint null | 1 authorized, 2 denied, 3 canceled |
| n_prot | text null | |
| dh_recbto | timestamptz null | |
| tp_evento | text null | |
| n_seq_evento | smallint null | |
| x_evento | text null | |
| storage_key | text | path relative to `XML_STORAGE_DIR` |
| sha256 | char(64) | of decompressed XML |
| size_bytes | int | |
| source | text | `DIST_NSU` \| `CONS_NSU` \| `CONS_CH_NFE` \| `IMPORT` |
| superseded_by | uuid null | `RES_NFE` row → `PROC_NFE` row for the same `ch_nfe` |

Indexes: unique `(company_id, nsu) where nsu is not null`; unique `(company_id, sha256)`; btree on `(company_id, ch_nfe)`, `(company_id, dh_emi)`, `(company_id, cnpj_emit)`, `(company_id, doc_type)`, `(company_id, c_sit_nfe)`.

### 5.6 `xm_recovery_queue`
`company_id, nsu bigint, status (PENDING | RECOVERED | NOT_FOUND_DISCARDED | FAILED), retry_count int, next_attempt_at timestamptz, last_c_stat, last_x_motivo, document_id uuid null`. Unique `(company_id, nsu)`.

### 5.7 `xm_manifestations`
`company_id, ch_nfe, tp_evento ('210210'), n_seq_evento (1), status (PENDING | SENT | REGISTERED | DUPLICATE | REJECTED | FAILED), c_stat, x_motivo, protocol, attempts, next_attempt_at, signed_xml_storage_key null`. Unique `(company_id, ch_nfe, tp_evento)`.

### 5.8 Shared: `notifications`
`tenant_id, company_id null, kind (CERT_EXPIRING_30|15|7, CERT_EXPIRED, SYNC_PAUSED_AUTH, SYNC_AUDIT_589, SEFAZ_UNAVAILABLE), message_pt text, created_at, read_at`. UI shows a bell with unread count.

### 5.9 XML storage
`XmlStorage` interface (`put(key, buf)`, `get(key)`, `exists(key)`), v1 implementation on the filesystem under `XML_STORAGE_DIR`:
`{tenantId}/{companyCnpj}/{yyyy}/{mm}/{docType}/{chNFe or 'nsu-'+nsu}{-tpEvento-nSeq}.xml`, falling back to `{sha256}.xml` when neither key exists. Writes are atomic (temp file + rename). Files are written **before** the DB transaction that records them commits; orphan files are harmless.

## 6. SEFAZ integration and anti-abuse engine

### 6.0 Anti-abuse rules (NT 2014.002 item 3.11.4 — referenced as Rule 1–5 throughout)

All rules are scoped **per 14-digit CNPJ + environment** (= one `xm_companies` row), as mandated by the product spec. Branches sharing an 8-digit base and a certificate have independent state, locks and quotas.

- **Rule 1 — No more documents:** `cStat=137` or `ultNSU == maxNSU` → no `distNSU` for that CNPJ for 65 min (`dist_not_before`).
- **Rule 2 — Sequential pagination:** `cStat=138` and `ultNSU < maxNSU` → persist batch + `ultNSU`/`maxNSU` atomically and continue immediately; never two concurrent `distNSU` for the same CNPJ.
- **Rule 3 — Improper consumption:** `cStat=656` → halt ALL requests (`distNSU`, `consNSU`, `consChNFe`, events) for 65 min (`locked_until`). Any request during the SEFAZ block restarts it.
- **Rule 4 — Point-query quota:** `consNSU` + `consChNFe` combined ≤ 18 per rolling 60 min.
- **Rule 5 — Error codes:** §6.5.

### 6.1 State machine (per company = per 14-digit CNPJ + environment)

```
             ┌───────────── 138 & ultNSU<maxNSU (continue immediately) ─────────────┐
             ▼                                                                      │
  ┌────────► ACTIVE ── distNSU ──► 138 & ult<max ──────────────────────────────────┘
  │            │  └──────────────► 137 or ult==max ──► WAITING_WINDOW (dist_not_before = now+65m)
  │            │                                            │ now ≥ dist_not_before
  │            │◄───────────────────────────────────────────┘
  │            ├── 656 ─────────────► LOCKED_656 (locked_until = now+65m; enqueue gaps)
  │            ├── 108/109/network ─► BACKOFF (backoff_until = now + backoff(attempts))
  │            ├── 589 ─────────────► PAUSED_AUDIT (manual "Ressincronizar")
  │            └── auth codes ──────► PAUSED_AUTH (manual "Retomar" after fixing cert)
  │
  │  LOCKED_656 ── now ≥ locked_until ──► RECOVERING_GAPS (if PENDING items exist) else ACTIVE
  │  RECOVERING_GAPS ── consNSU per item (quota) ── 656 ──► LOCKED_656
  │  RECOVERING_GAPS ── no PENDING ≤ target ──► local_ult_nsu = target; target = null; ACTIVE
  └── BACKOFF ── now ≥ backoff_until ──► resume_status (then resume_status = null)
```

Status values: `ACTIVE`, `WAITING_WINDOW`, `LOCKED_656`, `RECOVERING_GAPS`, `BACKOFF`, `PAUSED_AUTH`, `PAUSED_AUDIT`, `DISABLED` (company inactive). UI labels in §9.

The state machine is a **pure function** in `domain/sync-state-machine.ts`:
`transition(state: SyncState, event: SyncEvent, now: Date, config): { state: SyncState; effects: Effect[] }` where effects are data (`EnqueueGaps{from,to}`, `PersistDocuments`, `Notify{kind}`, `EnqueueCiencia{chNFe[]}`). Application code applies effects inside one DB transaction. Exhaustively unit-tested.

### 6.2 Dispatch guard (the single choke point)

Every outbound SEFAZ call, from any origin, goes through `SefazGateway.dispatch(companyId, queryType, origin, buildRequest)`:

1. **Reserve (one DB transaction):**
   - `SELECT … FROM xm_sync_state WHERE company_id=$1 FOR UPDATE` (row lock serializes all dispatchers for this CNPJ).
   - Reject with `CompanyLocked` if `locked_until > now` or `backoff_until > now` (all query types).
   - Reject with `CompanyPaused` if status in `PAUSED_AUTH`, `PAUSED_AUDIT`, `DISABLED`.
   - For `DIST_NSU`: reject if `dist_not_before > now`, if status is `LOCKED_656` or `RECOVERING_GAPS`, or if the caller does not hold the lease (`lease_owner = workerId and lease_until > now`).
   - For `CONS_NSU`/`CONS_CH_NFE`: count rows in `xm_sefaz_requests` for this company with those query types and `started_at > now − 60 min`; reject with `QuotaExceeded{retryAt}` if count ≥ 18 (manual) or ≥ `RECOVERY_QUOTA` (recovery, default 15 — leaves 3 slots for manual lookups).
   - Insert the `xm_sefaz_requests` row with `status=IN_FLIGHT`. Commit.
2. **Call** SEFAZ via `SefazTransport` (timeout 60 s).
3. **Record** response on the same row and apply state transition (separate transaction, again `FOR UPDATE` on the state row).

Because the reservation row exists before the call, the quota can never be exceeded even with concurrent callers or crashes.

### 6.3 Request construction (`distDFeInt` v1.01)

```xml
<distDFeInt xmlns="http://www.portalfiscal.inf.br/nfe" versao="1.01">
  <tpAmb>1|2</tpAmb>
  <cUFAutor>{IBGE UF code of company}</cUFAutor>
  <CNPJ>{14 digits}</CNPJ>
  <distNSU><ultNSU>{15 digits}</ultNSU></distNSU>
  <!-- | <consNSU><NSU>{15 digits}</NSU></consNSU> -->
  <!-- | <consChNFe><chNFe>{44 digits}</chNFe></consChNFe> -->
</distDFeInt>
```

- Wrapped in SOAP 1.2 envelope: `<soap12:Body><nfeDistDFeInteresse xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe"><nfeDadosMsg>{distDFeInt}</nfeDadosMsg></nfeDistDFeInteresse></soap12:Body>`; `Content-Type: application/soap+xml; charset=utf-8; action="http://www.portalfiscal.inf.br/nfe/wsdl/NFeDistribuicaoDFe/nfeDistDFeInteresse"`.
- No XML declaration inside `nfeDadosMsg`, no namespace prefixes in the data area (`404`), UTF-8 (`402`). Builder asserts `Buffer.byteLength(body) ≤ 10 240` (`214`) before dispatch.
- Endpoints are configuration (`SEFAZ_DIST_URL_PROD`, `SEFAZ_DIST_URL_HOM`, `SEFAZ_EVENT_URL_PROD`, `SEFAZ_EVENT_URL_HOM`) with defaults:
  - Dist prod `https://www1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx`
  - Dist hom `https://hom1.nfe.fazenda.gov.br/NFeDistribuicaoDFe/NFeDistribuicaoDFe.asmx`
  - Event prod `https://www.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx`
  - Event hom `https://hom1.nfe.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx`
  - **Must be verified against the SEFAZ portal before Milestone 1 integration testing.**
- mTLS: `https.Agent({ pfx, passphrase, ca: ICP_BRASIL_CA_BUNDLE, minVersion: 'TLSv1.2', keepAlive: true })`, cached per certificate fingerprint. CA bundle file path from `ICP_BRASIL_CA_PATH` (shipped in repo under `server/certs/icp-brasil/`).

### 6.4 Response processing (`retDistDFeInt`)

1. Parse `tpAmb, verAplic, cStat, xMotivo, dhResp, ultNSU, maxNSU, loteDistDFeInt`.
2. For each `docZip`: read `NSU` attribute (may be absent → `nsu = null`), `schema`; `gunzipSync(Buffer.from(text,'base64'))` → UTF-8 XML. A doc that fails to decode is stored as `UNKNOWN` with the raw base64 kept, logged, and does not abort the batch.
3. Classify by schema prefix (`resNFe`, `procNFe`, `resEvento`, `procEventoNFe`, else `UNKNOWN`); extract metadata per §5.5.
4. **One transaction:** upsert documents (ignore conflicts on `(company_id,nsu)` and `(company_id,sha256)`), link `superseded_by` when a `PROC_NFE` arrives for an existing `RES_NFE`, enqueue ciência for new `RES_NFE` with `c_sit_nfe=1` when `auto_ciencia`, then update `local_ult_nsu = ultNSU`, `max_nsu = maxNSU`, status. **`local_ult_nsu` is never advanced in a different transaction than the documents.**
5. Emit `xm.document.ingested` after commit.

The same `IngestionService.ingest(companyId, docs, source)` is used by `distNSU`, `consNSU` (recovery) and `consChNFe` (manual). Automatic ciência applies to every new `RES_NFE` regardless of source.

### 6.5 cStat handling (distNSU)

| cStat | Meaning | Action |
|---|---|---|
| 138 | Documents found | Persist; if `ultNSU < maxNSU` → stay `ACTIVE`, run next cycle immediately (same lease); else → `WAITING_WINDOW` (+65 min) |
| 137 | No documents | Persist `ultNSU/maxNSU` if present; `WAITING_WINDOW` (+65 min). Also covers the first call of a new/inactive (>60 days) interested party, which activates NSU generation. |
| 656 | Improper consumption | §7. `LOCKED_656`, `locked_until = now+65m`. |
| 108, 109 | Service unavailable | `BACKOFF`: `backoff_until = now + min(5m·2^attempts, 60m)`; notify `SEFAZ_UNAVAILABLE` at attempts = 3. |
| 589 | NSU > maxNSU in AN | `PAUSED_AUDIT`, notify. UI action "Ressincronizar" lets an admin set `local_ult_nsu` (e.g., to returned `maxNSU`/`ultNSU`) and resume. |
| 280, 281, 283, 284, 285, 286, 472, 473, 593 | Certificate/auth | `PAUSED_AUTH`, `pause_reason=CERT_ERROR_<cStat>`, notify with `pt-BR` text. Admin action "Retomar". |
| 402, 404, 214, 215, 225, 252 etc. (schema/format) | Our bug | `PAUSED_AUDIT` with `pause_reason=REQUEST_INVALID_<cStat>`; log full request. Never retry automatically. Admin action "Retomar" (no NSU change) after a fix is deployed. |
| 217, 614–619, 632, 640, 641, 653, 654 | Document-level rejection | Only expected for point queries: mark that lookup failed; no state change. |
| Transport error / timeout | Unknown if SEFAZ processed | `BACKOFF` (same formula). Next `distNSU` re-sends the same `ultNSU`; if SEFAZ already advanced and answers `656`, §7 recovers the gap. |
| Any other | Unknown | Treat as `BACKOFF` + log at `error`. |

For `consNSU`/`consChNFe`: `138` store doc; `137` "not found"; `656` → company `LOCKED_656` (all services); 108/109 → `BACKOFF`; auth codes → `PAUSED_AUTH`; document-level codes → lookup failed only.

### 6.6 Manual `consChNFe`

`POST /api/xml-manager/companies/:id/lookups/access-key { chNFe }`: validates 44 digits + mod-11 check digit; goes through the gateway synchronously (origin `MANUAL`). Responses: `200 { status: 'FOUND', documentId }`, or `200 { status: 'NOT_FOUND', cStat, message }` for 137/document-level codes (`message` = pt-BR text; HTTP 404 is reserved for tenancy/missing resources), `409 CompanyLocked {until}`, `429 QuotaExceeded {retryAt, used, limit}`. Returns only NF-e (never events) per NT.

### 6.7 Ciência automática (`NFeRecepcaoEvento4`, event 210210)

- Job `ciencia` claims companies with `PENDING` manifestations whose `next_attempt_at ≤ now`, not locked/backing off, builds lots of **up to 20 events** (`envEvento versao="1.00"`, `idLote` = 15-digit monotonic), each:
  `infEvento Id="ID210210{chNFe}{nSeqEvento:02}"`, `cOrgao=91`, `tpAmb`, `CNPJ`, `chNFe`, `dhEvento` (local time with offset, `YYYY-MM-DDThh:mm:ss-03:00` format, from Clock in `America/Sao_Paulo`), `tpEvento=210210`, `nSeqEvento=1`, `verEvento=1.00`, `detEvento versao="1.00"` → `descEvento=Ciencia da Operacao`.
- Each `infEvento` is signed (XMLDSig enveloped, RSA-SHA1, SHA-1 digest, C14N, `Reference URI="#ID…"`, `X509Certificate` in `KeyInfo`).
- Goes through `SefazGateway` (service `RECEPCAO_EVENTO`, query type `EVENT_CIENCIA`): honors `locked_until`/`backoff_until`/paused, **not** counted in the 18/h point-query quota. Max 1 lot per company per worker tick.
- Per-event result: `135`/`136` → `REGISTERED` (store protocol); `573` (duplicate) → `DUPLICATE` (success); auth codes → pause company as §6.5; other rejections → `REJECTED` (no retry) with `xMotivo`; transport/108/109 → retry with backoff, `FAILED` after 10 attempts.
- Ciência is only sent for `RES_NFE` with `c_sit_nfe = 1`. `procNFe` arrives later through normal `distNSU`.
- Automatic enqueue happens only when `tenant_settings.manual_ciencia = false`. Manual: `POST /api/xml-manager/documents/:id/ciencia` (any role) inserts a `PENDING` manifestation (idempotent) and the `ciencia` job sends it on the next tick; UI shows `Pendente` → `Enviada` → `Registrada`.
- `656` on this service also locks the company (conservative: same rule as Rule 3).
- The exact event cStat list and event-service rate limits **must be confirmed against the NT for Manifestação do Destinatário before Milestone 2 ends**; unknown cStats → `REJECTED` + log.

### 6.8 Scheduler jobs

| job | claims | cadence |
|---|---|---|
| `dist-sync` | companies with status `ACTIVE`, or `WAITING_WINDOW` with `dist_not_before ≤ now`, `locked_until`/`backoff_until` null or past, no live lease. Takes lease (90 s, renewed per cycle). Loops cycles while 138 & ult<max, max 20 cycles per claim. | every tick |
| `lock-expiry` | `LOCKED_656` with `locked_until ≤ now` → `RECOVERING_GAPS` if pending items else `ACTIVE`; `BACKOFF` with `backoff_until ≤ now` → resume status | every tick |
| `gap-recovery` | `RECOVERING_GAPS` companies; processes PENDING items ascending while gateway allows (quota) | every tick |
| `ciencia` | §6.7 | every tick |
| `cert-expiry` | certificates expiring in 30/15/7 days or expired; one notification per threshold | hourly |

## 7. NSU Gap Recovery Queue

Exactly as the product spec, made precise:

1. On `656` from `distNSU` with returned `ultNSU = S` and `local_ult_nsu = L`:
   - `status = LOCKED_656`, `locked_until = now + 65 min`.
   - If `S > L`: insert NSUs `L+1 … S` into `xm_recovery_queue` (`PENDING`, `ON CONFLICT DO NOTHING`), skipping NSUs already present in `xm_documents` for the company; set `recovery_target_nsu = max(existing target, S)`.
   - If `S ≤ L` or `ultNSU` absent: no gaps; lock only, then resume `ACTIVE`.
   - Guard: if `S − L > MAX_GAP_ENQUEUE` (default 5 000) → `PAUSED_AUDIT` with `pause_reason=GAP_TOO_LARGE`, store `recovery_target_nsu = S` without enqueueing, notify; admin chooses `accept-large-gap` or `resync` (§8). At 15/h, 5 000 NSUs take ~14 days. The 65-min lock still applies.
2. While `LOCKED_656` or `RECOVERING_GAPS`: no `distNSU`.
3. After the lock: `RECOVERING_GAPS`; recovery processes items ascending via `consNSU` (`origin=RECOVERY`, quota 15/h):
   - `138` → store doc (source `CONS_NSU`), item `RECOVERED`.
   - `137` → `NOT_FOUND_DISCARDED`.
   - `656` → company `LOCKED_656` (+65 min), item stays `PENDING`, stop.
   - 108/109/transport → `retry_count++`, `next_attempt_at = now + backoff`; company `BACKOFF`.
   - auth codes → `PAUSED_AUTH`.
   - document-level rejection → `FAILED` (counts as resolved).
4. When no `PENDING` items ≤ `recovery_target_nsu`: `local_ult_nsu = recovery_target_nsu`, target null, `ACTIVE`. This is the **only** place (besides admin `resync`) where `local_ult_nsu` advances without documents in the same transaction — intentional, because every NSU in the range is resolved (`RECOVERED`, `NOT_FOUND_DISCARDED` or `FAILED`).
5. The semantics of `656` (returned `ultNSU` = last NSU SEFAZ already delivered to this interested party, so `L+1…S` were delivered to someone and are missing locally) come from the product spec citing NT v1.14. Confirm with the first real 656 sample in homologation; fixtures follow this reading.

## 8. API surface (all under `/api`, JSON, English identifiers)

- `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`
- `GET|POST /users`, `PATCH /users/:id` (admin)
- `GET /notifications`, `POST /notifications/:id/read`
- `/xml-manager`:
  - `GET|POST /certificates` (multipart upload: file + password), `DELETE /certificates/:id` (only if unused)
  - `GET|POST /companies`, `GET|PATCH /companies/:id`
  - `GET /companies/:id/sync-state` (state + quota `{used, limit}` + countdowns + recovery progress `{done, total}`)
  - `POST /companies/:id/actions/resume` (from `PAUSED_AUTH` or `PAUSED_AUDIT`; no NSU change → `ACTIVE`, or `RECOVERING_GAPS` if PENDING items exist)
  - `POST /companies/:id/actions/resync { ultNsu }` (from `PAUSED_AUDIT` only; sets `local_ult_nsu`, cancels PENDING items with `nsu ≤ ultNsu` → `NOT_FOUND_DISCARDED` with `last_x_motivo='Descartado por ressincronização manual'`, clears target, writes an audit notification)
  - `POST /companies/:id/actions/accept-large-gap` (from `PAUSED_AUDIT` with `GAP_TOO_LARGE`; enqueues the stored gap and goes to `LOCKED_656`/`RECOVERING_GAPS` as normal). The alternative "skip" is `resync` with the SEFAZ `ultNSU`, which accepts losing those documents and is recorded.
  - `PATCH /companies/:id` may change `initial_ult_nsu` only while no `distNSU` has ever been sent for the company; it also sets `local_ult_nsu`.
  - `GET /companies/:id/recovery-queue?status=&page=`
  - `POST /companies/:id/lookups/access-key`
  - `GET /sefaz-requests?companyId=&queryType=&from=&to=&page=` (audit log)
  - `GET /documents?companyId=&from=&to=&chNFe=&emitter=&docType=&cSitNFe=&page=&pageSize=`
  - `GET /documents/:id`, `GET /documents/:id/xml` (download), `POST /documents/export { ids[] | filter }` → streamed ZIP (max 5 000 files)
  - `POST /documents/:id/ciencia` (manual ciência)
  - `POST /imports` (multipart `.xml`/`.zip`, max 200 MB) → `{ imported, duplicates, skipped[] }`
  - `GET|PATCH /settings` (`{ manualCiencia }`, admin for PATCH)
  - `GET /dashboard?companyId=&from=&to=` (KPIs, daily series, per-CNPJ status rows, latest events, latest 10 documents)

Route placement: companies, certificates, settings, users and notifications are shared-kernel routes under `/api/companies`, `/api/certificates`, `/api/settings`, `/api/users`, `/api/notifications` (the paths written as `/xml-manager/companies…` above for sync/recovery/lookup actions stay under `/api/xml-manager`). The authoritative list is plan contract C7.

Errors: `{ error: { code: 'COMPANY_LOCKED', message: '<pt-BR text>', details } }`. `code` is English; `message` is `pt-BR` and is what the UI shows.

## 9. Web UI (`pt-BR`)

Navigation is an **accordion sidebar**: each group header (with icon and chevron) opens/closes its items; the group containing the current page starts open. The whole sidebar can also be collapsed to a 72 px icon rail via the ☰ button. Groups: **Gestor de XML** (Painel, Explorador de XML, Consulta por chave, Fila de recuperação, Log SEFAZ), **Cadastros** (Empresas, Certificados), **Sistema** (Configurações, Usuários). Each future module adds one group. Previous flat list for reference: **Painel**, **Explorador de XML**, **Consulta por Chave**, **Fila de Recuperação**, **Log SEFAZ**, **Empresas e Certificados**, **Configurações** (ciência manual, importar/exportar, usuários), bell **Notificações**.

### 9.1 Approved layout (reference image: `docs/design/painel-referencia.jpg`)

The approved look is the reference image (approved by the product owner on 2026-11-29). Product name in the UI: **"GestorXML"** (placeholder; must come from one constant `PRODUCT_NAME` in `web/src/shared/brand.ts` so it can be renamed in one place). The earlier canvas (https://claude.ai/artifact/MFuCax6eCT74CVFb5SXPek) remains the reference for the *other* screens' content, restyled to this look.

**Design tokens** (Tailwind theme, `web/tailwind.config.ts`):
| token | value | use |
|---|---|---|
| `sidebar` | `#0F172A` | sidebar background; text `#E2E8F0`, muted `#94A3B8` |
| `sidebar-active` | `#334155` | selected sub-item background |
| `page` | `#F8FAFC` | main background |
| `card` | `#FFFFFF`, border `#E2E8F0`, radius 12 px, shadow `0 1px 2px rgb(15 23 42 / 0.06)` | all panels |
| `primary` | `#4F46E5` (hover `#4338CA`) | primary buttons ("Importar XML"), focus rings |
| `chart-a` / `chart-b` | `#6366F1` / `#10B981` | chart series |
| status | success `#DCFCE7/#166534`, warning `#FEF3C7/#92400E`, danger `#FEE2E2/#991B1B`, info `#DBEAFE/#1E40AF`, neutral `#E2E8F0/#1E293B` | badges (bg/text) |
| font | Inter 400/500/600/700 | everything |

**App shell**
- **Sidebar (dark, 264 px; collapsible to 72 px icon rail via ☰):**
  1. Logo mark + `GestorXML`.
  2. **CNPJ selector** (pill button): `Todos os CNPJs` or `Matriz • CNPJ 12.345.678/0001-90` / `Filial • …`. Lists only the current tenant's companies. The selection is global UI state (persisted in `localStorage`) and filters every screen.
  3. **Accordion groups** (icon + label + chevron; click toggles; the group of the current page starts open): **Gestor de XML** → Painel, Explorador de XML, Consulta por chave, Fila de recuperação (amber count badge = PENDING items), Log SEFAZ (status dot: green ok / amber backoff / red any CNPJ locked or paused); **Cadastros** → Empresas, Certificados; **Sistema** → Configurações, Usuários.
  4. Footer: SEFAZ health chip `SEFAZ Nacional • Operacional` (green) / `Instável` (amber: any 108/109/transport error in the last 15 min) / `Indisponível` (red: all requests in last 15 min failed); user avatar (initials) + name, menu with "Sair".
- **Header (each page):** title + one-line subtitle on the left; on the right a global search box (`Buscar por chave de 44 dígitos, CNPJ ou número…` → opens Explorador filtered), a period selector (`Novembro 2026`, month granularity, default current month), and the page's primary action button.

**Painel (home)**, top to bottom:
1. Title `Painel de Gestão XML`, subtitle `Visão consolidada de notas recebidas, manifestação e sincronização SEFAZ`; primary button `+ Importar XML`.
2. **KPI row (4 cards):**
   - `XMLs Recebidos` — count of documents ingested in the period (all doc types) + green chip `+8,4% este mês` (vs previous equal period; red if negative) + small sparkline (daily counts).
   - `Valor Total Movimentado` — sum of `v_nf` of distinct NF-e (`PROC_NFE`, else `RES_NFE`, deduplicated by `ch_nfe`, excluding canceled/denied) emitted in the period; caption `NF-e`.
   - `Fila de Recuperação` — amber pill `N pendentes` (PENDING items) + caption `Reprocessamento automático ativo` (or `Nenhuma lacuna` when 0).
   - `Sincronização SEFAZ` — success rate over the last 24 h = requests with a SEFAZ answer that is not 108/109 ÷ all requests, as `99,98%` + colored dot; caption `Última leitura há 2 min` (last COMPLETED request).
3. **Chart card** `Volume de Captura Diária`: grouped bars per day of the period, series `NF-e completa` (chart-b) and `Resumos e eventos` (chart-a), plus a smoothed area line of the total. Recharts.
4. **Right column (beside chart):**
   - `Consulta Rápida por Chave`: input (44 digits, masked) + `Consultar` → same flow as the Consulta por chave page (§6.6), result toast + link to the document.
   - `Status Fila & SEFAZ`: **one row per CNPJ** in scope (selector), each with colored dot + short text, e.g. `Matriz • Ativo • sincronizado 11:42`, `Filial Santos • Recuperando 2/5`, `Serviços • Bloqueado (656) • 58:40` (countdown ticks client-side), then up to 3 latest system events (`Manifestação automática • 11:40`). Clicking a CNPJ row opens a drawer with the full sync-state detail (status badge, último NSU local, máx. NSU, cota `X / 18`, próxima consulta, botões Retomar/Ressincronizar when applicable).
5. **Table card** `Últimos XMLs Capturados` (10 rows, link `Ver todos` → Explorador): columns `Documento` (`NF-e nº 000.482.910` or `Evento • Cancelamento`), `Emitente`, `Valor`, `Status SEFAZ` badge (`Autorizada` green, `Cancelada` red, `Denegada` neutral, `Aguardando ciência` info, `Ciência registrada` info), `Data/Hora`, `Ações` (download XML icon; `Dar ciência` icon-button when pending).

**Scope notes vs. the reference image** (architect calls):
- The image shows **CT-e** — out of scope for v1 (NF-e only). Labels say NF-e.
- The image shows a **DANFE** action — DANFE PDF generation is **not in v1**; listed in the Roadmap. v1 shows only "Baixar XML".
- Sparkline/percent, chart and KPIs are computed by one endpoint `GET /api/xml-manager/dashboard?companyId=&from=&to=` returning all numbers in one call.

Other screens (Explorador, Consulta por chave, Fila de recuperação, Log SEFAZ, Empresas, Certificados, Configurações, Usuários) follow the content of the canvas artboards, restyled with the shell and tokens above.

Status labels:

| status | badge |
|---|---|
| ACTIVE | `Ativo` |
| WAITING_WINDOW | `Aguardando janela de 1h` + countdown |
| LOCKED_656 | `Bloqueado (656)` + countdown |
| RECOVERING_GAPS | `Recuperando lacunas` + progress `X / Y NSUs` |
| BACKOFF | `SEFAZ indisponível — nova tentativa em mm:ss` |
| PAUSED_AUTH | `Pausado — erro de certificado` |
| PAUSED_AUDIT | `Pausado — requer revisão` |
| DISABLED | `Desativado` |

Polling every 5 s (TanStack Query `refetchInterval`); countdowns tick client-side. Dates `dd/MM/yyyy HH:mm` in `America/Sao_Paulo`, money `R$ 1.234,56`, CNPJ masked `00.000.000/0000-00`.

Explorador de XML: filters (empresa, período de emissão, chave, CNPJ/nome do emitente, tipo: `NF-e completa` / `Resumo NF-e` / `Eventos`, situação: `Autorizada` / `Denegada` / `Cancelada`), paged table, row click → drawer with structured fields + "Baixar XML", multi-select → "Exportar ZIP".

All UI strings live in `web/src/shared/messages.ts` (single `pt-BR` catalog keyed by English ids). No hardcoded literal Portuguese strings in components except via the catalog.

## 10. Configuration (env)

`DATABASE_URL`, `APP_ENCRYPTION_KEY`, `XML_STORAGE_DIR`, `ICP_BRASIL_CA_PATH`, `SEFAZ_*_URL_*` (§6.3), `WORKER_TICK_MS=5000`, `LOCK_MINUTES=65`, `WINDOW_MINUTES=65`, `POINT_QUOTA_PER_HOUR=18`, `RECOVERY_QUOTA_PER_HOUR=15`, `MAX_GAP_ENQUEUE=5000`, `SESSION_IDLE_HOURS=12`, `PORT=3000`. `LOCK_MINUTES`, `WINDOW_MINUTES`, `POINT_QUOTA_PER_HOUR` are validated with **floors** (≥65, ≥65, ≤18): config cannot relax the invariants.

## 11. Testing strategy

- TDD mandatory (RED → GREEN → REFACTOR) — see `CLAUDE.md`.
- **Unit (no I/O):** NSU formatting, CNPJ/CPF/chNFe check digits, cStat classifier, state machine transitions (table-driven, every row of §6.5 and §7), quota math, gap range generation, docZip decode, XML builders (compare against fixture strings), response parsers (fixtures), XMLDSig signing (verify with `xml-crypto` against a self-signed test PFX generated in fixtures).
- **Integration (real Postgres, fake Clock, fake `SefazTransport`):** gateway reservation/rejection under concurrency (two parallel dispatches → one wins), 18/h rolling window, lease exclusivity, full 656 → lock → recovery → ACTIVE scenario, ingestion transactionality (crash between docs and NSU impossible), tenant isolation on every repository.
- **API tests:** Fastify `inject` for auth, permission (admin vs member vs other tenant), validation messages in `pt-BR`.
- **Web:** Testing Library for status badges/countdowns, forms validation messages.
- **Fixtures:** `server/test/fixtures/sefaz/*.xml` — `ret-dist-138-batch.xml` (resNFe, procNFe, resEvento, procEventoNFe, one docZip without NSU), `ret-dist-137.xml`, `ret-dist-656.xml` (ultNSU 10), `ret-cons-nsu-138.xml`, `ret-cons-nsu-137.xml`, `ret-dist-108.xml`, `ret-dist-589.xml`, `ret-dist-593.xml`, `ret-evento-135.xml`, `ret-evento-573.xml`. Inner documents are real-shaped XML gzipped+base64 by a fixture helper script.
- No test may hit real SEFAZ. A manual homologation smoke checklist (`docs/plans/…` appendix) is run by a human with a real certificate.

## 12. Decisions made by the architect (review these)

1. Fastify (not NestJS) with explicit `ModuleDefinition` — less magic for the executor model.
2. Custom Postgres scheduler instead of pg-boss — the anti-abuse rules are per-CNPJ state, not generic jobs.
3. Recovery uses at most **15** of the 18 hourly point queries, reserving **3** for manual lookups.
4. A CNPJ+environment is globally unique across tenants.
5. Ciência only for authorized (`cSitNFe=1`) summaries; manual/automatic mode is one tenant-wide setting (automatic by default).
6. `656` from the event service also locks the company.
7. Gaps larger than 5 000 NSUs pause for human review instead of auto-enqueueing.
8. Transport errors on `distNSU` are treated like 108/109 (backoff), relying on 656-recovery if SEFAZ had processed the call.
9. In-app notifications only; no email in v1.
10. XMLs stored uncompressed on the local filesystem behind an `XmlStorage` interface (S3 later).
11. Tenants/first admin created via CLI; no self sign-up.
12. UI refresh by 5 s polling, not WebSockets/SSE.
13. Anti-abuse state and quotas are per 14-digit CNPJ (product spec), not per certificate or CNPJ base.
14. PF (CPF) certificates deferred to the Roadmap: the product targets companies.
15. Invalid-request errors pause into `PAUSED_AUDIT` and resume with "Retomar" (no NSU change).
16. One ingestion path for all three query modes; ciência applies to all.
17. `initial_ult_nsu` is editable only before the first `distNSU`, and seeds `local_ult_nsu`.
