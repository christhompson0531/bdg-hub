-- Add 'invoiced' status to invoices CHECK constraint
-- Workflow: unpaid -> closed -> invoiced -> paid
-- Back up child FK rows (invoice_items, email_logs) before rebuilding invoices on D1.
PRAGMA defer_foreign_keys = ON;

CREATE TABLE _invoice_items_bak AS SELECT * FROM invoice_items;
CREATE TABLE _email_logs_bak AS SELECT * FROM email_logs;

DELETE FROM email_logs;
DELETE FROM invoice_items;

CREATE TABLE invoices_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_invoice_id INTEGER UNIQUE,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  invoice_no TEXT NOT NULL UNIQUE,
  invoice_date TEXT NOT NULL,
  due_date TEXT DEFAULT NULL,
  billing_address TEXT DEFAULT '',
  shipping_address TEXT DEFAULT '',
  subtotal REAL NOT NULL DEFAULT 0,
  tax_rate REAL NOT NULL DEFAULT 0,
  tax_amount REAL NOT NULL DEFAULT 0,
  payable_amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'closed', 'invoiced', 'paid')),
  sent_at TEXT DEFAULT NULL,
  sent_to TEXT DEFAULT '',
  brevo_message_id TEXT DEFAULT '',
  paid_at TEXT DEFAULT NULL,
  payment_ref TEXT DEFAULT '',
  r2_pdf_key TEXT DEFAULT '',
  remark TEXT DEFAULT '',
  is_deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO invoices_new (
  id, legacy_invoice_id, client_id, invoice_no, invoice_date, due_date,
  billing_address, shipping_address, subtotal, tax_rate, tax_amount, payable_amount,
  status, sent_at, sent_to, brevo_message_id, paid_at, payment_ref,
  r2_pdf_key, remark, is_deleted, created_at, updated_at
)
SELECT
  id, legacy_invoice_id, client_id, invoice_no, invoice_date, due_date,
  billing_address, shipping_address, subtotal, tax_rate, tax_amount, payable_amount,
  CASE WHEN status = 'sent' THEN 'invoiced' ELSE status END,
  sent_at, sent_to, brevo_message_id, paid_at, payment_ref,
  r2_pdf_key, remark, is_deleted, created_at, updated_at
FROM invoices;

DROP TABLE invoices;
ALTER TABLE invoices_new RENAME TO invoices;

INSERT OR IGNORE INTO invoice_items (id, invoice_id, entry_date, description, qty, unit_price, is_taxable, line_total, source_transaction_id)
SELECT id, invoice_id, entry_date, description, qty, unit_price, is_taxable, line_total, source_transaction_id FROM _invoice_items_bak;

INSERT OR IGNORE INTO email_logs (id, invoice_id, to_emails, cc_emails, subject, is_test_mode, brevo_message_id, http_status, error_message, created_at)
SELECT id, invoice_id, to_emails, cc_emails, subject, is_test_mode, brevo_message_id, http_status, error_message, created_at FROM _email_logs_bak;

DROP TABLE _invoice_items_bak;
DROP TABLE _email_logs_bak;

CREATE INDEX IF NOT EXISTS idx_invoices_client ON invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status, is_deleted);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date DESC);
