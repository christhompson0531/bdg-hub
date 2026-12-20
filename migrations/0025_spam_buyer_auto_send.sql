-- Separate configurable auto-send controls for BDG Spam-Agency buyers (starts ON at 3/day)
ALTER TABLE company_settings ADD COLUMN spam_auto_send_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE company_settings ADD COLUMN spam_auto_send_daily_cap INTEGER NOT NULL DEFAULT 3;
