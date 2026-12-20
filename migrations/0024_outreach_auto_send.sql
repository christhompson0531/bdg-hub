-- Configurable outreach auto-send settings (starts ON at 10/day for bdg-local)
ALTER TABLE company_settings ADD COLUMN outreach_auto_send_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE company_settings ADD COLUMN outreach_auto_send_daily_cap INTEGER NOT NULL DEFAULT 10;
ALTER TABLE company_settings ADD COLUMN outreach_auto_send_campaign TEXT NOT NULL DEFAULT 'bdg-local';

-- Remove the old hardcoded 25/day ceiling from company_settings.outreach_daily_cap (0 = no manual cap)
UPDATE company_settings SET outreach_daily_cap = 0 WHERE id = 1 AND outreach_daily_cap = 25;
