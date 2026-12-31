#!/usr/bin/env python3
"""
Auto-syncs Bootstrap Digital Group's complete 6-department ecosystem + live bootpie n8n workflows
directly into BDG Hub v2 (/api/ecosystem/sync) so the 1-page Ecosystem Map stays self-updating.
"""
import json
import subprocess
import urllib.request

ENV_PATH = "/home/chris/.config/bootstrap/bdg-hub.env"
env = dict(line.strip().split("=", 1) for line in open(ENV_PATH) if "=" in line and not line.startswith("#"))
HUB_URL = env["BDG_HUB_URL"].rstrip("/")
TOKEN = env["BDG_HUB_API_TOKEN"]


def get_live_n8n_workflows():
    try:
        out = subprocess.check_output(
            [
                "docker", "exec", "n8n", "node", "-e",
                'const {DatabaseSync}=require("node:sqlite");'
                'const db=new DatabaseSync("/home/node/.n8n/database.sqlite",{readOnly:true});'
                'console.log(JSON.stringify(db.prepare("SELECT id, name, active FROM workflow_entity").all()));'
            ],
            text=True, timeout=15
        )
        return {w["id"]: w for w in json.loads(out)}
    except Exception as e:
        print("WARN: could not read n8n workflows:", e)
        return {}


def main():
    n8n = get_live_n8n_workflows()

    def n8n_status(wf_id):
        if wf_id in n8n:
            return "live" if n8n[wf_id].get("active") else "paused"
        return "planned"

    processes = [
        # === 1. SALES & LEAD GEN ===
        {
            "process_key": "sales_cakeboot_saas_trials",
            "department": "sales",
            "name": "Cakeboot v2.0 SaaS Trial Funnel (New Inbound Stream)",
            "tool_stack": "cakeboot.com + try.cakeboot.com + *.cakeboot.com + Brevo + #bdg-private",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Real-Time + Weekly Drip",
            "n8n_workflow_id": "",
            "notes": "Self-serve 30-day sandbox provisioning (2/day, 4/wk, 6/mo guardrails), email verification, auto-tagged 'cakeboot-saas-trial' lead in BDG Hub, Slack #bdg-private alert, 1x/week feature drip with 1-click unsubscribe, $9 Founder / $39 Pro / Enterprise tiers.",
        },
        {
            "process_key": "sales_lead_scout",
            "department": "sales",
            "name": "Local -> Global Lead Scout, Auditor & Bounce Retry",
            "tool_stack": "bootpie Python + OSM Overpass + Brave + Cloudflare D1",
            "autonomy": "autopilot",
            "status": n8n_status("BdgLeadScout0008"),
            "schedule": "Twice Daily (2:14 AM / PM)",
            "n8n_workflow_id": "BdgLeadScout0008",
            "notes": "Strict root-domain dedup, real TLS/mobile/copyright/404/MX checks, plus secondary-email retry on high-score hard-bounced domains.",
        },
        {
            "process_key": "sales_outreach_brevo",
            "department": "sales",
            "name": "Auto-Send, Day-5 Follow-Up, 5% Bounce Breaker & 14d Archiver",
            "tool_stack": "BDG Hub v2 (Cloudflare Cron) + Brevo API + DNC Guardrails",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Every 15m + Daily 10 AM / 1 AM",
            "n8n_workflow_id": "",
            "notes": "Initial outreach + automatic Day-5 follow-up (max 2 touches), automatic pause if 24h hard-bounce rate > 5%, and nightly auto-archive of cold non-responders after 14 days.",
        },
        {
            "process_key": "sales_brevo_signal_sync",
            "department": "sales",
            "name": "Brevo Delivery, Open & Hard-Bounce Auto-Suppression",
            "tool_stack": "Brevo Webhook + Cloudflare 15m Cron (cf-brevo-sync)",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Real-Time + Every 15m",
            "n8n_workflow_id": "",
            "notes": "Tracks delivered/opened/clicked/bounced signals; auto-inserts hard_bounce & invalid emails into email-only DNC and retires dead leads.",
        },
        {
            "process_key": "sales_spam_monetization",
            "department": "sales",
            "name": "Spam-to-Buyer Monetization & Auto-Send (25/day)",
            "tool_stack": "BDG Hub v2 (cf-spam-send) + Brevo + 24h Maildir Safety Net",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Every 15 min (max 25/day)",
            "n8n_workflow_id": "",
            "notes": "463+ agency buyers harvested from spam/inquiries, rotating 5-pack lead samples, pitched-only reply verification guard.",
        },
        {
            "process_key": "sales_brave_eom_sweeper",
            "department": "sales",
            "name": "Brave End-of-Month Quota Sweeper (Zero-AI)",
            "tool_stack": "Bootpie Cron (brave_eom_sweeper.py) + Brave Search API",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "11:10 AM & 7:10 PM (27th-31st)",
            "n8n_workflow_id": "",
            "notes": "Reserves 45 queries/day + 25 safety buffer under 995/mo cap and sweeps surplus free Brave queries into bdg-us-industrial & bdg-usa-heartland.",
        },
        {
            "process_key": "sales_deep_crawl_enricher",
            "department": "sales",
            "name": "Deep-Crawl Form-Only Email Enricher (Zero-AI / 0 Brave)",
            "tool_stack": "Bootpie Cron (deep_crawl_enricher.py) + DNS MX Check",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "6:20 AM & 6:20 PM Daily",
            "n8n_workflow_id": "",
            "notes": "Directly crawls /contact, /about, /team, /quote, /rfq, /privacy-policy, /terms on form-only leads with masked-email filter & MX verification. 0 Brave queries.",
        },
        {
            "process_key": "sales_osm_nightly",
            "department": "sales",
            "name": "OpenStreetMap Overpass Lead Discovery (Zero-AI / 0 Brave)",
            "tool_stack": "Bootpie Cron (lead_scanner.py --mode osm) + Overpass API",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "2:15 AM Nightly",
            "n8n_workflow_id": "",
            "notes": "Unlimited free OSM discovery across national ring -> bdg-usa-heartland (up to 90 sites/night, flock-serialized for RAM safety).",
        },
        {
            "process_key": "sales_opendata_scout",
            "department": "sales",
            "name": "Free Municipal Open-Data / Socrata Lead Scout (Zero-AI)",
            "tool_stack": "Bootpie Cron (free_opendata_scout.py) + Public Socrata APIs",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "1:45 AM Tue & Fri",
            "n8n_workflow_id": "",
            "notes": "Pulls public no-key business/contractor datasets (Austin TX, Seattle WA) and runs full SSL/TTFB/mobile/copyright audit via lead_scanner.py.",
        },
        {
            "process_key": "sales_upwork_monitor",
            "department": "sales",
            "name": "Upwork 100%-AI Gig Monitor -> #bdg-private",
            "tool_stack": "Bootpie Cron (upwork_monitor.py) + Brave + /api/upwork/notify",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "8:35 AM, 2:35 PM, 8:35 PM Daily",
            "n8n_workflow_id": "",
            "notes": "Alerts #bdg-private on 75+/100 100%-AI-deliverable Upwork gigs (Cloudflare/n8n/WordPress/API). 2 Brave queries/run.",
        },
        {
            "process_key": "sales_scr_dealers",
            "department": "sales",
            "name": "Short Circuit Repair Dealer Outreach",
            "tool_stack": "Bootpie Cron (scr_dealer_scout.py) + Brevo + Brave Search",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Daily Cron",
            "n8n_workflow_id": "",
            "notes": "Live dealer discovery & Brevo outreach on marketing@shortcircuitrepair.com (995/mo free Brave cap).",
        },
        {
            "process_key": "sales_growth_optimizer",
            "department": "sales",
            "name": "Autonomous Conversion Optimizer & Upgrade Advisor",
            "tool_stack": "Bootpie Cron (bdg_growth_optimizer.py) + /api/campaigns/performance + /api/capacities",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Daily 07:30 PT",
            "n8n_workflow_id": "",
            "notes": "Scores campaigns by open/click/reply/won conversions, auto-promotes winners via /api/campaigns/rebalance, and posts deduped Cloudflare ($5/mo) & Brevo (20k) upgrade advisories. 2027 Goal: >=5% reply rate, 1st paid pack before Jan 1, scale to 667/day once proven.",
        },
        {
            "process_key": "sales_source_expander",
            "department": "sales",
            "name": "Hourly Source & Query Expander + Pi 5 Enrich Bank",
            "tool_stack": "Bootpie Cron (bdg_source_expander.py) + OSM Overpass + CMS NPI + Dynamic Brave + #bdg",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Hourly (:45)",
            "n8n_workflow_id": "",
            "notes": "Rotates untapped US industrial metros & CMS NPI specialties with 30d saturation cooldowns, probes /contact HTML, allocates dynamic Brave email-lookup budget, upserts qualified leads, and banks JS/un-enriched sites into pi5_enrich_bank.jsonl.",
        },
        {
            "process_key": "sales_npi_medical_scout",
            "department": "sales",
            "name": "Federal CMS NPI Medical & Dental Lead Scout (0 Brave)",
            "tool_stack": "Bootpie Cron (npi_medical_scout.py) + CMS NPI Registry API",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Daily 02:15 PT",
            "n8n_workflow_id": "",
            "notes": "Discovers independent US dentists, chiropractors, optometrists & clinics with live website bug audits into bdg-medical-dental.",
        },
        {
            "process_key": "sales_intent_feeds",
            "department": "sales",
            "name": "High-Intent Feed Monitor (HN / WWR / Remotive)",
            "tool_stack": "Bootpie Cron (intent_feed_monitor.py) + #bdg-private",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "4x Daily (0 Brave)",
            "n8n_workflow_id": "",
            "notes": "Monitors live freelance/engineering demand feeds with 0 Brave queries and alerts #bdg-private.",
        },
        {
            "process_key": "sales_hot_opens_bot",
            "department": "sales",
            "name": "Hot-Opens 8AM Follow-Up Bot (Human-Delay Filtered)",
            "tool_stack": "Cloudflare Worker Cron (cf-hot-opens-followup) + Brevo",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Mon-Fri 08:00 PT",
            "n8n_workflow_id": "",
            "notes": "Filters out <120s security-scanner opens, sends warm 2nd-touch follow-ups (strict 2-touch cap), already landed real warm prospect replies.",
        },
        {
            "process_key": "sales_ai_reply_triage",
            "department": "sales",
            "name": "Workers AI Reply Triage & No-Nag Auto-Drafter",
            "tool_stack": "Cloudflare Workers AI (llama-3.1-8b-instruct-fast) + Cakeboot UI",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Real-Time Push",
            "n8n_workflow_id": "",
            "notes": "Filters spam/OOO/vendor self-pitches, categorizes sentiment & confidence, and pre-drafts respectful, zero-nag consultative replies.",
        },
        {
            "process_key": "fin_closed_loop_lead_packs",
            "department": "finance",
            "name": "Closed-Loop 1-Click Checkout & Instant CSV Fulfillment",
            "tool_stack": "Square Production API (/api/payments/square-link) + /api/webhooks/lead-pack-sale + Brevo",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Real-Time Webhook + Persistent API",
            "n8n_workflow_id": "",
            "notes": "Mints 1-click Square checkout links on the fly, auto-logs $10/$95/$195 revenue into BDG Finance Hub, and emails 30-lead role_desk CSV packs within 10s.",
        },
        {
            "process_key": "ops_secure_client_intake",
            "department": "operations",
            "name": "AES-256-GCM One-Time Client Credential Intake Portal",
            "tool_stack": "BDG Hub v2 (/secure-intake/:token) + Cakeboot Vault",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "On-Demand HTTPS",
            "n8n_workflow_id": "",
            "notes": "Self-destructing HTTPS onboarding link that encrypts client registrar/hosting/CMS logins straight into domain_secrets Vault + pings Slack.",
        },
        {
            "process_key": "mkt_monthly_newsletter",
            "department": "sales",
            "name": "Monthly BDG Newsletter Bot (Brag Metrics + 5-Star Reviews)",
            "tool_stack": "Bootpie Cron (bdg_newsletter_bot.py) + /api/marketing/brag-metrics + Brevo",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "1st of Month 09:00 PT",
            "n8n_workflow_id": "",
            "notes": "Auto-enrolls every new client, pulls live fleet uptime % brag metrics, latest blog post & 5-star Google reviews, and sends CAN-SPAM compliant HTML dispatches.",
        },
        {
            "process_key": "mkt_weekly_blog",
            "department": "sales",
            "name": "Weekly BDG SEO Blog Publisher Bot (WordPress + Yoast)",
            "tool_stack": "Bootpie Cron (bdg_blog_bot.py) + WP-CLI + Yoast SEO + LiteSpeed Cache",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Tuesdays 10:00 AM PT",
            "n8n_workflow_id": "",
            "notes": "Publishes weekly SEO-optimized engineering & SMB posts with featured images, Yoast meta/tags/schema, and live client uptime brag metrics directly to bootstrapdigitalgroup.com.",
        },
        {
            "process_key": "mkt_monthly_client_reports",
            "department": "sales",
            "name": "Monthly Client Uptime, Speed & GA4 Report Bot (Draft Queue)",
            "tool_stack": "Bootpie Cron (bdg_monthly_client_report_bot.py) + /api/marketing/client-reports + Brevo",
            "autonomy": "approval",
            "status": "live",
            "schedule": "2nd of Month 08:30 PT",
            "n8n_workflow_id": "",
            "notes": "Generates per-client HTML draft reports with live fleet uptime %, TTFB response speed, SSL status & GA4 tracking verification — queued in Cakeboot for 1-click send.",
        },

        # === 2. FINANCE & BILLING ===
        {
            "process_key": "fin_edge_invoicing",
            "department": "finance",
            "name": "Edge PDF Invoicing (Unpaid -> Closed -> Invoiced -> Paid)",
            "tool_stack": "BDG Hub v2 (Cloudflare Workers + pdf-lib + Brevo)",
            "autonomy": "approval",
            "status": "live",
            "schedule": "1-Click Send + Recurring Drafts",
            "n8n_workflow_id": "",
            "notes": "Enforces Closed guard before send; auto-moves to Invoiced on Brevo 2xx; nightly recurring draft invoice generator.",
        },
        {
            "process_key": "fin_passthrough_reconcile",
            "department": "finance",
            "name": "Registrar Pass-Through Tagger & Auto-Invoicer",
            "tool_stack": "BDG Hub v2 (cf-passthrough-reconcile + D1)",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Nightly 1:00 AM PST",
            "n8n_workflow_id": "",
            "notes": "Tags Namecheap/DreamHost/GoDaddy charges, maps domains to clients, bills oldest open or new unpaid invoice.",
        },
        {
            "process_key": "fin_payment_audit",
            "department": "finance",
            "name": "Weekly Registrar & Hosting Payment Card Expiry Audit",
            "tool_stack": "BDG Hub v2 (cf-payment-audit) + Slack #general",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Mondays 6:15 AM PST (Cloudflare)",
            "n8n_workflow_id": "",
            "notes": "Migrated from bootpie n8n to Cloudflare (~172ms); warns <= 62 days before all valid cards expire on monitored Vault accounts.",
        },
        {
            "process_key": "fin_monthly_digest",
            "department": "finance",
            "name": "Private Monthly Executive Financial & Pipeline Digest",
            "tool_stack": "BDG Hub v2 (cf-monthly-digest) + Slack #bdg-private",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "1st of Month 8:00 AM PST",
            "n8n_workflow_id": "",
            "notes": "Sends YTD revenue, expenses, net profit, open invoices, unbilled pass-throughs, and lead conversions exclusively to private #bdg-private channel.",
        },
        {
            "process_key": "fin_bridge_backup",
            "department": "finance",
            "name": "Finance Bridge, Auto Home Deduction & CSV Backup",
            "tool_stack": "bootpie n8n + BDG Hub API + AX86/Pi Storage",
            "autonomy": "autopilot",
            "status": n8n_status("BdgFinanceBr0007"),
            "schedule": "Daily 10:30 PM + Webhook",
            "n8n_workflow_id": "BdgFinanceBr0007",
            "notes": "Chase/Namecheap/Citi/SBIC Bank parser, auto $27.25/mo home internet deduction, CSV backup.",
        },

        # === 3. OPERATIONS & HOSTING ===
        {
            "process_key": "ops_uptime_monitor",
            "department": "operations",
            "name": "2-Min Idle-Aware Site Uptime & SSL Monitor",
            "tool_stack": "bootpie Python (uptime_check.py) + D1 Live Sync + Slack",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Every 2 min (when idle, <=20s window)",
            "n8n_workflow_id": "",
            "notes": "Moved out of n8n to save Pi RAM/SQLite wear; checks all 24 URLs in ~6-8s, updates Sites & SSL Registry live, and triggers AI Site Self-Healer on 2 consecutive failures.",
        },
        {
            "process_key": "ops_site_healer",
            "department": "operations",
            "name": "AI Site Self-Healer (Reversible Playbooks + Auto-Rollback)",
            "tool_stack": "bootpie Python (auto_heal_site.py) + cPanel UAPI + Gemini/Rules",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "On Outage (2+ fails, 2h cooldown)",
            "n8n_workflow_id": "",
            "notes": "Inspects error_log & recent plugins/htaccess via cPanel UAPI, executes safe reversible fixes (disable crashing plugin, restore .htaccess backup, renew LE SSL), verifies HTTP 200, and auto-rolls back if still down.",
        },
        {
            "process_key": "ops_sites_d1_sync",
            "department": "operations",
            "name": "22-Domain HTTP Uptime Sync (Cloudflare Edge)",
            "tool_stack": "BDG Hub v2 (cf-sites-health) + Cloudflare D1",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Every 6 Hours (Cloudflare)",
            "n8n_workflow_id": "",
            "notes": "Migrated from 69s bootpie n8n job to ~8s parallel Cloudflare Worker check across all 22 domains.",
        },
        {
            "process_key": "ops_automation_watchdog",
            "department": "operations",
            "name": "Automation Health Watchdog (Auto 1st-Pass Fix + Slack)",
            "tool_stack": "BDG Hub v2 (cf-watchdog) + /automations Dashboard",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Hourly (Cloudflare)",
            "n8n_workflow_id": "",
            "notes": "Monitors all 17 Cloudflare & bootpie services for failures or staleness; auto-retries failing Cloudflare tasks once before alerting Slack.",
        },
        {
            "process_key": "ops_ssl_autorenew",
            "department": "operations",
            "name": "Free Let's Encrypt SSL Auto-Renewal",
            "tool_stack": "bootpie n8n + cPanel API (SslAutoRenew0003)",
            "autonomy": "autopilot",
            "status": n8n_status("SslAutoRenew0003"),
            "schedule": "Daily 3:15 AM",
            "n8n_workflow_id": "SslAutoRenew0003",
            "notes": "Auto-renews non-Origin-CA domains (execpsyc, workpsyc, careerpsyc, adamflowerstenor) and reports telemetry to Automation Health.",
        },

        # === 4. INBOX, SPAM & PRIVACY ===
        {
            "process_key": "inbox_cf_email_push",
            "department": "inbox",
            "name": "Real-Time Push Email Router (info@ & sales@)",
            "tool_stack": "cPanel Copy-Forwarder -> inbound.bootstrapdigitalgroup.com -> bdg-email-router -> BDG Hub",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Real-Time Push (<1s) + 24h Safety Net",
            "n8n_workflow_id": "",
            "notes": "Cloudflare Email Routing subdomain forwards copies of info@/sales@ to bdg-email-router Worker without touching root MX; replaced 15m Maildir polling with a 4 AM daily safety net.",
        },
        {
            "process_key": "inbox_bdg_triage",
            "department": "inbox",
            "name": "BDG AI Email Triage & Spam Filter",
            "tool_stack": "bootpie n8n + IMAP + Gemini LLM",
            "autonomy": "autopilot",
            "status": n8n_status("usShgLZKsQ2e3pZt"),
            "schedule": "Every 3 min",
            "n8n_workflow_id": "usShgLZKsQ2e3pZt",
            "notes": "Filters cold pitches & fake applicants; forwards FINANCE_ALERT to Finance Bridge.",
        },
        {
            "process_key": "inbox_scotty_spam",
            "department": "inbox",
            "name": "Scotty Email Spam Filter",
            "tool_stack": "bootpie n8n + IMAP + Gemini LLM",
            "autonomy": "autopilot",
            "status": n8n_status("ScottySpam0005"),
            "schedule": "Every 6 min",
            "n8n_workflow_id": "ScottySpam0005",
            "notes": "Live automated spam triage for scotty-don@cablespeed.com.",
        },

        # === 5. SECURITY, VAULT & BACKUPS ===
        {
            "process_key": "sec_bootpie_backup",
            "department": "security",
            "name": "Automated Off-Site Encrypted Backups (KV + AX86)",
            "tool_stack": "bootpie (offsite_backup.py) + AES-256 + Cloudflare KV + AX86 Drive",
            "autonomy": "autopilot",
            "status": n8n_status("BootpieBackup004"),
            "schedule": "Daily / Weekly Sun 5:30 AM",
            "n8n_workflow_id": "BootpieBackup004",
            "notes": "Encrypted D1 + bootpie n8n/scripts snapshots uploaded to Cloudflare KV (8-week retention) and AX86 USB drive.",
        },
        {
            "process_key": "sec_bitwarden_2fa",
            "department": "security",
            "name": "Domain Secret Vault (AES-256-GCM) & 2FA Guardrails",
            "tool_stack": "Cakeboot v2.0 AES-256 Vault (114 accounts) + TOTP + Audit Log",
            "autonomy": "approval",
            "status": "live",
            "schedule": "Live on Edge (/vault)",
            "n8n_workflow_id": "",
            "notes": "Encrypted registrar, hosting, CMS, and email vault with per-client RBAC scoping and payment card monitoring.",
        },
        {
            "process_key": "sec_privacy_cookie_consent",
            "department": "security",
            "name": "2027 Privacy Policy, security.txt & Cookie Consent Mode v2",
            "tool_stack": "BDG WP + mixedwiki WP + Cakeboot Edge + CSP Nonces",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Always-On",
            "n8n_workflow_id": "",
            "notes": "Granular consent modal wired to GA4 Consent Mode v2 across BDG properties + strict CSP/HSTS headers.",
        },
        {
            "process_key": "sec_github_context_vault",
            "department": "security",
            "name": "Portable AI Context Vault & Public Portfolio",
            "tool_stack": "GitHub Private (bdg-ops-context / runbook) + Public (bdg-hub)",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "Auto-Synced on Change",
            "n8n_workflow_id": "",
            "notes": "Zero plaintext secrets; model-independent AGENTS.md & RUNBOOK.md.",
        },

        # === 6. CLIENT DELIVERY & APPS ===
        {
            "process_key": "del_cakeboot_saas_platform",
            "department": "delivery",
            "name": "Cakeboot v2.0 Multi-Tenant SaaS (*.cakeboot.com)",
            "tool_stack": "Cloudflare Worker (cakeboot-saas) + D1 (cakeboot-saas-db) + Brevo",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "24/7 Edge ($0/mo Free Tier)",
            "n8n_workflow_id": "",
            "notes": "Isolated wildcard-subdomain sandboxes (e.g. puppycutz.cakeboot.com) with 30d+30d eval, 3-user cap, persistent AI customizations, and automated capacity alerts.",
        },
        {
            "process_key": "del_bdg_hub_edge",
            "department": "delivery",
            "name": "BDG Hub v2 Control Plane (Command Center & CRM)",
            "tool_stack": "Cloudflare Workers + D1 (bdg-hub-db) + Hono + Turnstile",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "24/7 Edge ($0/mo)",
            "n8n_workflow_id": "",
            "notes": "Clients, invoices, ledger, 22 sites, leads, vault, Brave/Brevo admin settings, and Automation Health dashboard.",
        },
        {
            "process_key": "del_client_sites_scr",
            "department": "delivery",
            "name": "Managed Client Sites (Cloudflare Edge + 15-Yr Origin CA SSL)",
            "tool_stack": "14 Active Cloudflare Zones + cPanel / DreamHost Origins",
            "autonomy": "autopilot",
            "status": "live",
            "schedule": "24/7 Edge",
            "n8n_workflow_id": "",
            "notes": "Full (Strict) SSL, HTTP/3, Brotli, security headers, weekly security & nightly GA4 audits.",
        },
    ]

    # Auto-discover ANY additional active n8n workflows on bootpie not yet listed (skip intentionally retired ones)
    known_wf_ids = {p["n8n_workflow_id"] for p in processes if p["n8n_workflow_id"]}
    retired_wf_ids = {"Uoch4Ni9Ck78PIrT", "BdgSitesSync0006", "BdgCardAudit0011"}
    for wf_id, wf in n8n.items():
        if wf_id not in known_wf_ids and wf_id not in retired_wf_ids and wf.get("active"):
            processes.append({
                "process_key": f"n8n_auto_{wf_id.lower()}",
                "department": "operations",
                "name": wf.get("name") or wf_id,
                "tool_stack": f"bootpie n8n ({wf_id})",
                "autonomy": "autopilot",
                "status": "live",
                "schedule": "n8n Managed",
                "n8n_workflow_id": wf_id,
                "notes": "Auto-discovered active workflow from bootpie n8n.",
            })

    req = urllib.request.Request(
        f"{HUB_URL}/api/ecosystem/sync",
        data=json.dumps({"processes": processes}).encode("utf-8"),
        method="POST",
        headers={
            "Authorization": f"Bearer {TOKEN}",
            "Content-Type": "application/json",
            "User-Agent": "BDG-Bridge/2.0",
        },
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        res = json.loads(r.read().decode())
    print("ECOSYSTEM SYNCED:", json.dumps(res), f"| live_n8n_detected={len(n8n)}")


if __name__ == "__main__":
    main()
