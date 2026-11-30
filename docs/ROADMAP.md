# Roadmap — FuturaNet fiscal platform

Design: `docs/design/xml-manager-design.md`. Implementation plan: `docs/plans/xml-manager-plan.md`.

## Module 1 — Gestor de XML (`xml-manager`) — v1

| Milestone | Scope | Done when |
|---|---|---|
| **M0 — Baseline** | Monorepo (pnpm), server/web packages, TypeScript strict, ESLint (module boundaries), Vitest, Postgres via Docker Compose, Drizzle migrations, `pnpm verify` green. | `pnpm verify` green on a clean clone. |
| **M1 — SEFAZ core** | Clock, config (with invariant floors), NSU/CNPJ/chave utils, `distDFeInt` builder (3 modes, size/encoding guards), SOAP envelope, `retDistDFeInt` parser, docZip Base64+Gzip extractor, schema classifier + metadata extractors, `SefazTransport` (mTLS https.Agent) + fake, cStat classifier, `envEvento` ciência builder + XMLDSig signer, `retEnvEvento` parser. | All units tested with fixtures; no network. |
| **M2 — Persistence, state machine, anti-abuse** | Shared tables (tenants, users, sessions, companies, certificates, notifications, tenant_settings), xm_ tables, AES-256-GCM secrets, certificate import, pure sync state machine, `SefazGateway` dispatch guard (row lock, quota ledger, leases), `IngestionService`, `dist-sync`, `lock-expiry`, `ciencia` jobs, worker loop. | Integration tests prove every Rule 1–5 scenario and concurrency. |
| **M3 — NSU gap recovery** | 656 gap calculation + idempotent enqueue, `MAX_GAP_ENQUEUE` guard, `gap-recovery` job with 15/h quota, completion → ACTIVE, admin `resync` / `accept-large-gap`. | End-to-end 656 → lock → recovery → ACTIVE test green. |
| **M4 — Storage, companies, APIs** | Filesystem `XmlStorage`, auth (login/session/roles), tenancy guard, companies + Receita lookup (BrasilAPI provider; Serpro stub), SEFAZ IE lookup stub interface, certificates API, documents search/detail/download/ZIP export, XML import, manual consChNFe, manual ciência, settings, dashboard endpoint, notifications, cert-expiry job, CLI (create-tenant, create-user). | API tests incl. tenant isolation on every route. |
| **M5 — pt-BR web UI** | App shell (dark accordion sidebar, CNPJ selector, header search, period selector), Login, Painel (KPIs, chart, quick lookup, status panel, latest XMLs), Explorador de XML, Consulta por chave, Fila de recuperação, Log SEFAZ, Empresas, Certificados, Configurações, Usuários. | Component tests green; manual homologation checklist passed by a human. |

### v1.x follow-ups (Gestor de XML)
- DANFE PDF generation (shown in the reference image, deferred).
- Other manifestation events: Confirmação (210200), Desconhecimento (210220), Operação não Realizada (210240).
- `consChNFe` bulk queue from an imported list of access keys (history of CNPJs inactive > 60 days).
- Serpro Consulta CNPJ provider (paid, official) behind `CompanyRegistryProvider`.
- SEFAZ `CadConsultaCadastro4` per-UF implementation for Inscrição Estadual.
- PF (CPF) certificates and interested parties.
- Email notifications; encryption key rotation; S3-compatible `XmlStorage`.
- **Alphanumeric CNPJ** (Receita Federal issues them from July 2026): accept `[0-9A-Z]{12}[0-9]{2}`, check digits with each character valued `charCode - 48` (same weights, mod 11), uppercase normalization, masks `AA.AAA.AAA/AAAA-DD`. Confirm first that the SEFAZ `distDFeInt`/`TCnpj` schema and the certificate OIDs accept them. Localized in `shared/ids/cnpj.ts` (server) and `shared/ids.ts` (web); DB columns are already `char(14)`.
- "Coexistence mode" per CNPJ (no SEFAZ polling, import-only) if customers keep a second system.

## M6 — Platform admin console (vendor side)
Separate area for PLATFORM users: customers (tenants) CRUD, onboarding wizard, suspend/reactivate, per-customer CNPJ health (locks, queues, certificate expiry), usage metrics, audited support access. Data model and authorization already distinguish PLATFORM vs CUSTOMER users in v1.

## Future modules (not designed yet — extension hooks only)
Each future module is a new folder under `server/src/modules/` and `web/src/modules/`, a new sidebar group and a new table prefix (see `CLAUDE.md` §2.7). Hooks already available from v1:
- Shared `companies` and `certificates` (with `getCertificateSigner(tenantId, companyId)` for signing).
- `xm.document.ingested` domain event on the in-process `EventBus`.
- xml-manager public API: `findDocumentsByAccessKey`, `getDocumentXml`.

Candidates (order to be decided): NF-e emission, CT-e/MDF-e distribution, NFS-e, accounting/ERP export, fiscal bookkeeping (escrituração).
