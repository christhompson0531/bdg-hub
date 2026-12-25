-- Customer-configurable Brave Search & Brevo integration settings in company_settings
ALTER TABLE company_settings ADD COLUMN brave_api_key_enc TEXT NOT NULL DEFAULT '';
ALTER TABLE company_settings ADD COLUMN brave_api_key_hint TEXT NOT NULL DEFAULT '';
ALTER TABLE company_settings ADD COLUMN brave_monthly_quota INTEGER NOT NULL DEFAULT 950;
ALTER TABLE company_settings ADD COLUMN brave_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE company_settings ADD COLUMN brevo_api_key_enc TEXT NOT NULL DEFAULT '';
ALTER TABLE company_settings ADD COLUMN brevo_api_key_hint TEXT NOT NULL DEFAULT '';
ALTER TABLE company_settings ADD COLUMN brevo_webhook_secret_enc TEXT NOT NULL DEFAULT '';
ALTER TABLE company_settings ADD COLUMN brevo_sender_name TEXT NOT NULL DEFAULT '';
ALTER TABLE company_settings ADD COLUMN brevo_sender_email TEXT NOT NULL DEFAULT '';
ALTER TABLE company_settings ADD COLUMN brevo_enabled INTEGER NOT NULL DEFAULT 1;
