# Bootpie5 (Raspberry Pi 5) Automation & Auto-Repair Plan

When `bootpie5` arrives (8 GB RAM + NVMe, ~3–4x CPU throughput over `bootpie3`), it will take over heavy browser, enrichment, and client auto-repair workloads:

## 1. Lead Enrichment Backlog Drain
- **Input:** `/home/chris/bdg-bridge/pi5_enrich_bank.jsonl` (continuously banked by `bootpie3` hourly `bdg_source_expander.py`).
- **Worker:** Headless Playwright + multi-page `/contact`, `/about`, `/team` extractor (`20–30` concurrent workers) to recover emails and audit JS-rendered sites (Wix, Squarespace, React) where static `urllib` misses.
- **Target:** Drain backlog at `400–800` domains/day while sustaining `350–550` newly `qualified` leads/day.

## 2. Client Auto-Repair & Vault Worker
- **Trigger:** Polls or receives webhook when `client_intake_tokens` is submitted and `domain_secrets` is linked to a Client.
- **Auth:** Fetches encrypted credentials securely via Bearer token (`POST /api/vault/:id/reveal` over TLS) in memory only; never writes plaintext passwords to disk.
- **Automated Fixes (non-CAPTCHA / API / SFTP / SSH / WordPress):**
  - **Cloudflare / DNS:** Configure `Always Use HTTPS`, `Full (strict)` SSL, and HSTS via Cloudflare API when zone token/delegation is available.
  - **cPanel / SFTP / SSH:** Patch `.htaccess` HTTP→HTTPS redirects, `<meta name="viewport">` tags, and outdated copyright years (`© YYYY`), taking an automatic backup copy before editing.
  - **Registrar Portals with 2FA/CAPTCHA:** Automatically stage login, detect 2FA/CAPTCHA prompt, and trigger `#bdg-private` `<!channel>` alert so Chris/client only handles the 1-time code.
- **Post-Fix Verification:** Re-runs `lead_scoring.py` audit checks, verifies `200 OK` + HTTPS + viewport + copyright, updates Cakeboot Invoice/Client notes, and optionally purges client credentials from Vault on request.
