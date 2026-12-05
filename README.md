# BDG Hub v2

Edge-native agency operations hub built on **Cloudflare Workers**, **Cloudflare D1 (SQLite)**, **Cloudflare R2**, and **Hono** — designed to run at **\$0/month** on Cloudflare's free tier alongside a Raspberry Pi (`n8n`) automation bridge.

## Architecture

```mermaid
flowchart LR
    User["Admin UI / API"] --> Worker["Cloudflare Worker<br/>(Hono + TypeScript)"]
    Worker --> D1[("Cloudflare D1<br/>(SQLite)")]
    Worker --> R2[("Cloudflare R2<br/>(Invoice PDFs)")]
    Worker -->|PDF Invoice Email| Brevo["Brevo Transactional API"]
    N8N["Raspberry Pi n8n<br/>(Automation Bridge)"] <-->|Bearer Token REST API| Worker
    N8N -->|Ledger Sync| Sheets["Google Finance Sheet"]
    N8N -->|Alert Parsing| Banks["Bank & Registrar Email Alerts"]
```

## Capabilities

- **Invoicing & 1-Click PDF Delivery:** Generates branded PDF invoices directly at the edge (`pdf-lib`), archives copies in R2, and sends via Brevo with a safe Staging Test Mode toggle.
- **Financial Ledger + Billable Pass-Throughs:** Tracks revenue and expenses with automatic categorization, billable pass-through queueing (so client domain/hosting charges are never forgotten on invoices), and deduplicated ingestion via `external_source_id`.
- **Sites, Domains & SSL Asset Registry:** Tracks maintained domains, CDN providers, SSL expiration, domain renewals, and uptime health synced from n8n.
- **Legacy Migration Pipeline:** Automated parser (`scripts/migrate-legacy.mjs`) that converts legacy CakePHP SQL dumps and Google Sheets CSV ledgers into idempotent D1 SQL migrations — keeping real business data strictly outside version control.
- **Zero Plaintext Secrets:** Credentials stay in Wrangler Secrets / `.dev.vars`; client records store only password-vault item reference IDs.

## Quick Start (Local Development)

```bash
npm install
npm run types
npm run db:migrate:local
npm run db:seed:demo    # or apply your private migrated SQL file
npm run dev
```

## Legacy Data Migration (Private Data — Never Committed)

```bash
node scripts/migrate-legacy.mjs \
  --sql /path/to/database-original.sql \
  --csv /path/to/finance_2026.csv \
  --out /path/to/private_migration.sql

npx wrangler d1 execute bdg-hub-db --local --file=/path/to/private_migration.sql
```
