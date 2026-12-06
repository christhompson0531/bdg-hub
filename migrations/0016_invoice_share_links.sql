-- Add secure tokenized share links and Cloudflare D1 PDF archive for invoices
ALTER TABLE invoices ADD COLUMN share_token TEXT;
ALTER TABLE invoices ADD COLUMN share_created_at TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_share_token
  ON invoices(share_token)
  WHERE share_token IS NOT NULL AND share_token != '';

CREATE TABLE IF NOT EXISTS invoice_pdfs (
  invoice_id INTEGER PRIMARY KEY REFERENCES invoices(id) ON DELETE CASCADE,
  invoice_no TEXT NOT NULL,
  pdf_base64 TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
