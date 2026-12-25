-- Migration 0035: Register SCR customer automations under category='customer'
INSERT OR IGNORE INTO automation_services (service_key, name, runtime, category, schedule, expected_interval_min) VALUES
  ('pi-scr-dealer-scout', 'SCR — Brave West-of-MS Dealer Scout', 'bootpie_cron', 'customer', 'Tue & Fri 03:15 PT (Cap 1,600/mo)', 5760),
  ('scr-brevo-outreach', 'SCR — Brevo Dealer Outreach & Sync', 'cloudflare_worker', 'customer', 'Standby (Ready for Jan Launch)', 43200);
