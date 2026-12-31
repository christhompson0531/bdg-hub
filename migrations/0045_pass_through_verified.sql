-- Track whether an auto-tagged/predicted billable pass-through customer assignment has been verified by the user
ALTER TABLE transactions ADD COLUMN pass_through_verified INTEGER NOT NULL DEFAULT 0;
UPDATE transactions SET pass_through_verified = 1 WHERE billed_invoice_id IS NOT NULL;
