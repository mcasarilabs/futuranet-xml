# GestorXML

Multi-tenant SaaS for Brazilian companies: downloads NF-e documents from SEFAZ (Distribuição DF-e),
sends Ciência da Operação, and stores/indexes XMLs. First module of the FuturaNet fiscal platform.

- Design: `docs/design/xml-manager-design.md`
- Roadmap: `docs/ROADMAP.md`
- Implementation plan: `docs/plans/xml-manager-plan.md`
- Rules for contributors and AI agents: `CLAUDE.md`

## Quick start

Requirements: Node.js 22, pnpm 10, Docker (or an existing PostgreSQL 16).

```bash
cp .env.example .env        # then set APP_ENCRYPTION_KEY
pnpm install
pnpm db:up                  # PostgreSQL 16 on localhost:54329 (dbs: gestorxml, gestorxml_test)
                            # no Docker? use: pnpm db:up:local
pnpm db:migrate
pnpm verify                 # lint + typecheck + tests
pnpm dev:api                # http://localhost:3000/api/health
pnpm dev:web                # http://localhost:5173
```
