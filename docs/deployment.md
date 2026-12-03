# Deployment (Docker Compose)

## Requirements

- Docker Compose v2.
- Host clock synchronized via NTP/chrony (SEFAZ rejects skewed requests and the quota windows depend on time).
- Outbound HTTPS to the SEFAZ hosts (`www1.nfe.fazenda.gov.br`, `www.nfe.fazenda.gov.br`, `hom1.nfe.fazenda.gov.br`) and `brasilapi.com.br`.
- A `.env` file based on `.env.example` with a real `APP_ENCRYPTION_KEY` (keep it; losing it makes stored certificates unreadable).

## First run

```bash
docker compose up -d --build
docker compose exec app node server/dist/cli.js create-user --kind PLATFORM --email admin@example.com --name "Admin" --password "<at least 10 chars>"
```

The `app` service applies migrations on start. The UI is served at `http://<host>:3000`.
Create customer tenants and users with `create-tenant --name ...` and `create-user --kind CUSTOMER --tenant <id>`.
Run exactly one `worker` replica.

## Backups

- Database: `docker compose exec db pg_dump -U postgres gestorxml > gestorxml.sql`.
- XML files: back up the `xmldata` volume (`/data/xml`).
- Keep `APP_ENCRYPTION_KEY` backed up separately from the database dump.

## Upgrades

```bash
git pull
docker compose up -d --build
```

Migrations run automatically when `app` restarts. Take a backup first.

## Operations

- Logs: `docker compose logs -f app worker`.
- A SEFAZ block (cStat 656) locks the CNPJ for 65 minutes; do not restart or retry manually to "unblock" it.
- Never point development or test setups at real SEFAZ endpoints; homologation smoke tests follow `docs/manual-homologation-checklist.md`.
