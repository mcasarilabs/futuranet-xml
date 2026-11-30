# CLAUDE.md — GestorXML (FuturaNet fiscal platform)

Read this file completely before every task. These rules are non-negotiable. When a rule here conflicts with a plan step, **stop and report the conflict**; do not improvise.

Source of truth, in order: SEFAZ NT 2014.002 (latest) → `docs/design/xml-manager-design.md` → `docs/plans/xml-manager-plan.md` → this file's conventions. If the design and the plan disagree, the design wins; report it.

---

## 1. What this repository is

A **Modular Monolith** (TypeScript, Node.js 22, PostgreSQL 16, React) sold as a multi-tenant SaaS to Brazilian companies. The first module is **xml-manager** ("Gestor de XML"): it downloads NF-e documents from SEFAZ (`NFeDistribuicaoDFe`), sends Ciência da Operação (`NFeRecepcaoEvento4`), stores/indexes XMLs and shows them in a `pt-BR` UI.

Layout:
```
server/src/shared/          kernel: config, db, clock, crypto, auth, tenancy, companies, certificates, http, event bus
server/src/modules/<name>/  one folder per module; xml-manager is the only one in v1
web/src/shared/             app shell, api client, auth, brand, pt-BR message catalog
web/src/modules/<name>/     pages/components of a module
docs/                       design, roadmap, plans
```

Commands (run from repo root):
```
pnpm install
pnpm db:up            # start local Postgres 16 (docker compose, port 54329) — or point .env to an existing one
pnpm db:up:local      # same, WITHOUT Docker (cloud sandbox / CI): bash scripts/pg-local.sh — run it first in every fresh session; the database stops when the sandbox is recycled
pnpm db:migrate       # apply migrations to DATABASE_URL and TEST_DATABASE_URL
pnpm test             # all tests (server + web)
pnpm lint             # eslint
pnpm typecheck        # tsc --noEmit in every package
pnpm verify           # lint + format:check + typecheck + test — MUST be green before every commit
```

## 2. Modular Monolith boundaries

1. A module lives in `server/src/modules/<kebab-name>/` and `web/src/modules/<kebab-name>/`. Its **only** public entry is `index.ts`, exporting a `ModuleDefinition` (routes, jobs, db schema) and an explicit public API.
2. `shared/` **never** imports from `modules/`.
3. A module **never** imports another module's internal files. Cross-module calls go through the other module's `index.ts` only. ESLint (`import/no-restricted-paths`) enforces this; never disable that rule.
4. Each module owns its tables with a prefix (`xm_` = xml-manager). Shared tables have no prefix (`tenants`, `users`, `sessions`, `companies`, `certificates`, `notifications`, `tenant_settings`).
5. Every table holding customer data has `tenant_id uuid not null`. Every repository function takes `tenantId` as its **first** parameter and filters by it. The tenant id always comes from the authenticated session, **never** from the request body, query or path.
6. Cross-tenant code (scheduler claims in `jobs/`) is the only exception to rule 5 and must stay inside `jobs/`.
7. **Adding a module:** create both folders, export a `ModuleDefinition`, register it in `server/src/modules/registry.ts` and `web/src/modules/registry.ts`, add a sidebar group, choose a new 2–3 letter table prefix, add its migrations. Do not change `shared/` APIs to fit a module without a design update.

## 3. Platform vs. customer separation

- `users.kind = 'PLATFORM' | 'CUSTOMER'`. PLATFORM users (FuturaNet staff) have `tenant_id = null`; CUSTOMER users belong to exactly one tenant.
- A CUSTOMER user can see only their tenant's companies/CNPJs and data. A request for another tenant's resource by id returns **404** (never 403 — do not reveal existence).
- PLATFORM users see customer **metadata** (status, counts), never document content, unless a future audited "support access" feature exists.
- Every new API route needs an authorization test for: anonymous (401), other tenant (404), wrong role (403 where applicable).

## 4. SEFAZ anti-abuse invariants (NT 2014.002 item 3.11.4) — NEVER relax

All rules are per **14-digit CNPJ + environment** (= one `companies` row).

1. **Single choke point.** Every outbound SEFAZ HTTP call goes through `SefazGateway.dispatch(...)`. No other code may call `SefazTransport` directly. A test asserts this.
2. **Check before dispatch, atomically.** The gateway locks the `xm_sync_state` row (`FOR UPDATE`), checks `locked_until`, `backoff_until`, paused status, `dist_not_before`, and the hourly quota, then inserts the `xm_sefaz_requests` row (`IN_FLIGHT`) and commits **before** the HTTP call.
3. **Rule 1:** `cStat=137` or `ultNSU == maxNSU` → no `distNSU` for that CNPJ for **65 minutes**.
4. **Rule 2:** `cStat=138` and `ultNSU < maxNSU` → persist documents **and** `ultNSU/maxNSU` in **one transaction**, then continue. Never two concurrent `distNSU` for the same CNPJ (lease).
5. **Rule 3:** `cStat=656` → block **all** requests (dist, consNSU, consChNFe, events) for **65 minutes** (`locked_until`). Sending anything during the block restarts SEFAZ's timer.
6. **Rule 4:** `consNSU + consChNFe` ≤ **18** per rolling 60 minutes per CNPJ (recovery uses at most 15, leaving 3 for manual lookups). Reservation rows count even if the call failed.
7. **Rule 5:** cStat handling exactly as design §6.5 / §7. Unknown cStat → backoff + error log, never a blind retry loop.
8. Config can only make limits **stricter**: `LOCK_MINUTES ≥ 65`, `WINDOW_MINUTES ≥ 65`, `POINT_QUOTA_PER_HOUR ≤ 18`. Config validation fails fast otherwise.
9. `local_ult_nsu` advances only together with the documents it covers (exceptions: recovery completion and admin resync, design §7).
10. All time comes from the injected `Clock`. Never call `new Date()` / `Date.now()` in domain, application or job code.
11. No test, script or dev server may call real SEFAZ endpoints. Homologation smoke tests are manual, by a human, following the plan's checklist.
12. Never log or return: PFX bytes, certificate passwords, private keys, session tokens, `APP_ENCRYPTION_KEY`.

## 5. Localization rule

- **English:** all code, identifiers, file/folder names, DB tables/columns, API routes and JSON keys, error `code`s, log messages, comments, commit messages, technical docs.
- **Brazilian Portuguese (pt-BR):** everything a customer sees — UI labels, buttons, menus, tooltips, badges, toasts, validation/error `message`s, notifications, user-facing audit text.
- UI strings live **only** in `web/src/shared/messages.ts` (keyed by English ids). Server user-facing messages live in `server/src/shared/i18n/messages.pt-BR.ts`. No Portuguese literals elsewhere in `.ts/.tsx` (test assertions excepted).
- Formats: dates `dd/MM/yyyy HH:mm` (`America/Sao_Paulo`), money `R$ 1.234,56`, CNPJ `00.000.000/0000-00`, NSU 15 digits zero-padded.
- Product name comes from `PRODUCT_NAME` in `web/src/shared/brand.ts` (currently `"GestorXML"`).

## 6. TDD — mandatory RED → GREEN → REFACTOR

For every behavior change:
1. **RED:** write the test first. Run it. Confirm it fails **for the expected reason** (paste the failure line in your notes). A test that passes immediately is a wrong test.
2. **GREEN:** write the minimum code to pass. Run the single test, then the file.
3. **REFACTOR:** clean up with tests green.
4. Run `pnpm verify` before committing. Commit only on green.

Rules:
- No production code without a failing test that requires it (config/scaffold files excepted).
- Never delete, skip (`.skip`, `.only`, `xit`), or weaken a test to get green. If a test seems wrong, stop and report.
- SEFAZ is always faked via `SefazTransport` test doubles and XML fixtures in `server/test/fixtures/sefaz/`.
- Integration tests use the real Postgres at `TEST_DATABASE_URL`, with each test in a transaction rolled back or a truncated schema.
- Time-dependent tests use `FakeClock`; never `sleep`.

## 7. Verification before claiming done

Before saying a task is complete, you must have run, in this session, and seen pass:
- the specific tests of the task,
- `pnpm verify`.

Report the actual command output summary (number of tests passed). "Should work" is not verification. If anything fails, say so with the output.

## 8. Working agreement for the executor model

- Execute the plan **task by task, in order**: read `docs/plans/xml-manager-plan.md` (header only, see its "How to execute (cost rules)") and **only the milestone file** you are executing, `docs/plans/milestones/M<N>.md`. Never load the other milestone files. Do not skip, merge, or reorder tasks.
- Cost rules: one commit per task; print only summary lines of `pnpm verify`; do not re-read files you just wrote; `/clear` between milestones; stop at the end of each milestone and report.
- Models: follow the per-task model table of the milestone file (haiku = mechanical, sonnet = risky). **A task that fails twice is escalated to sonnet**; never keep retrying on the cheaper model.
- Do not add dependencies not listed in the plan or design. Do not change the stack.
- Do not rename files, tables, routes or types defined in the design/plan.
- If a task is ambiguous or impossible as written: stop, explain, and propose the smallest fix. Do not invent architecture.
- One commit per task (Conventional Commits, English): `feat(xml-manager): …`, `test(shared): …`, `chore: …`.
- Keep changes inside the files the task names.
