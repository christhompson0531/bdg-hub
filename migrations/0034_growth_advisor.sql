-- Register Daily 7:00 AM PT Growth & Revenue Advisor Bot -> #bdg-private
INSERT OR IGNORE INTO automation_services (service_key, name, runtime, category, schedule, expected_interval_min) VALUES
  ('cf-growth-advisor', 'Daily 7 AM Growth & Revenue Advisor', 'cloudflare_worker', 'billing', 'Daily 07:00 PT -> #bdg-private', 1560);
