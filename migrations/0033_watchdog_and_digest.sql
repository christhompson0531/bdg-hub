-- Register Automation Watchdog (auto-retry + Slack) and Monthly Financial Digest
INSERT OR IGNORE INTO automation_services (service_key, name, runtime, category, schedule, expected_interval_min) VALUES
  ('cf-watchdog', 'Automation Watchdog (Auto-Fix + Slack)', 'cloudflare_worker', 'operations', 'Hourly', 90),
  ('cf-monthly-digest', 'Monthly Financial & Pipeline Digest', 'cloudflare_worker', 'billing', 'Monthly 1st 08:00 PST', 46080);
