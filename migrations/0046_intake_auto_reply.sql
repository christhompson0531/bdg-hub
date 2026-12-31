-- 15-minute auto-draft & auto-send workflow for high-confidence client_intake_tokens submissions
ALTER TABLE client_intake_tokens ADD COLUMN auto_reply_subject TEXT DEFAULT '';
ALTER TABLE client_intake_tokens ADD COLUMN auto_reply_body TEXT DEFAULT '';
ALTER TABLE client_intake_tokens ADD COLUMN auto_reply_confidence INTEGER NOT NULL DEFAULT 0;
ALTER TABLE client_intake_tokens ADD COLUMN auto_reply_send_after TEXT;
ALTER TABLE client_intake_tokens ADD COLUMN auto_reply_sent_at TEXT;
ALTER TABLE client_intake_tokens ADD COLUMN auto_reply_canceled INTEGER NOT NULL DEFAULT 0;
