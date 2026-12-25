-- Automation Services & Execution Telemetry for Command Center (/automations)
CREATE TABLE IF NOT EXISTS automation_services (
  service_key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  runtime TEXT NOT NULL DEFAULT 'cloudflare_worker',
  category TEXT NOT NULL DEFAULT 'operations',
  schedule TEXT NOT NULL DEFAULT '',
  expected_interval_min INTEGER NOT NULL DEFAULT 60,
  status TEXT NOT NULL DEFAULT 'unknown',
  last_run_at TEXT DEFAULT '',
  last_success_at TEXT DEFAULT '',
  last_duration_ms INTEGER DEFAULT 0,
  last_summary TEXT DEFAULT '',
  last_error TEXT DEFAULT '',
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  total_runs INTEGER NOT NULL DEFAULT 0,
  total_failures INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS automation_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_key TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  duration_ms INTEGER NOT NULL DEFAULT 0,
  trigger_type TEXT NOT NULL DEFAULT 'cron',
  summary TEXT DEFAULT '',
  error_message TEXT DEFAULT '',
  details_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_automation_runs_key_created ON automation_runs(service_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_automation_runs_created ON automation_runs(created_at DESC);

INSERT OR IGNORE INTO automation_services (service_key, name, runtime, category, schedule, expected_interval_min) VALUES
  ('cf-brevo-sync', 'Brevo Lead Signal Sync', 'cloudflare_worker', 'leads', 'Every 15m', 25),
  ('cf-outreach-send', 'Lead Outreach Auto-Send', 'cloudflare_worker', 'leads', 'Every 15m', 25),
  ('cf-spam-send', 'Spam-Buyer Auto-Send', 'cloudflare_worker', 'leads', 'Every 15m', 25),
  ('cf-passthrough-reconcile', 'Pass-Through Billing Reconcile', 'cloudflare_worker', 'billing', 'Daily 01:00 PST', 1560),
  ('cf-recurring-invoices', 'Recurring Draft Invoices', 'cloudflare_worker', 'billing', 'Daily 01:00 PST', 1560),
  ('cf-day5-followup', 'Day-5 Lead Follow-Up Batch', 'cloudflare_worker', 'leads', 'Daily 10:00 PST', 1560),
  ('pi-uptime-check', 'Site Uptime & SSL Monitor', 'bootpie_cron', 'uptime', 'Every 2m (idle)', 15),
  ('pi-sites-health', 'Sites Health & SSL Sync', 'bootpie_n8n', 'uptime', 'Every 6h', 420),
  ('pi-ssl-renew', 'cPanel Let''s Encrypt Auto-Renew', 'bootpie_n8n', 'security', 'Daily', 1560),
  ('pi-offsite-backup', 'Off-Site Encrypted Backup (KV + AX86)', 'bootpie_n8n', 'backups', 'Weekly Sun 05:30 PST', 10500),
  ('pi-security-audit', 'Weekly Security & Perf Audit', 'bootpie_n8n', 'security', 'Weekly Mon 06:00 PST', 10500),
  ('pi-ga4-audit', 'Nightly GA4 Audit & Auto-Fix', 'bootpie_n8n', 'operations', 'Daily 02:30 PST', 1560);
