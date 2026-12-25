-- Register Cloudflare-migrated payment audit & sites health tasks
INSERT OR IGNORE INTO automation_services (service_key, name, runtime, category, schedule, expected_interval_min) VALUES
  ('cf-payment-audit', 'Weekly Payment Method Expiry Audit', 'cloudflare_worker', 'billing', 'Weekly Mon 06:15 PST', 10500),
  ('cf-sites-health', 'Sites HTTP Uptime Sync', 'cloudflare_worker', 'uptime', 'Every 6h', 420);
