-- BDG Hub v2 — Initial Cloudflare D1 (SQLite) Schema
-- Unifies legacy Cakeboot (projects, invoices, invoiceitems),
-- Financial Ledger (NEEDs 5, 9, 10), Sites/SSL Registry (NEED 2),
-- Vault Reference IDs (NEED 8), and Brevo Send Logs (NEED 1).

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS clients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  legacy_project_id INTEGER UNIQUE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'retiring', 'archived')),
  billing_email TEXT DEFAULT '',
  billing_cc TEXT DEFAULT '',
  billing_address TEXT DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT 'direct' CHECK (payment_method IN ('ach', 'check', 'zelle', 'square', 'direct')),
  billing_cadence TEXT NOT NULL DEFAULT 'ad_hoc' CHECK (billing_cadence IN ('every_4_months', 'annual_dec', 'annual', 'monthly', 'ad_hoc', 'none')),
  recurring_amount REAL DEFAULT 0,
  next_billing_date TEXT DEFAULT NULL,
  platform TEXT DEFAULT '',
  vault_item_id TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS invoices (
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
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'sent', 'paid', 'closed')),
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

CREATE INDEX IF NOT EXISTS idx_invoices_client ON invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status, is_deleted);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date DESC);

CREATE TABLE IF NOT EXISTS invoice_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  entry_date TEXT NOT NULL,
  description TEXT NOT NULL,
  qty REAL NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL DEFAULT 0,
  is_taxable INTEGER NOT NULL DEFAULT 0,
  line_total REAL NOT NULL DEFAULT 0,
  source_transaction_id INTEGER DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items(invoice_id);

CREATE TABLE IF NOT EXISTS sites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  domain TEXT NOT NULL UNIQUE,
  client_id INTEGER REFERENCES clients(id),
  host_provider TEXT NOT NULL DEFAULT 'namecheap_cpanel',
  registrar TEXT NOT NULL DEFAULT 'namecheap',
  cdn_provider TEXT NOT NULL DEFAULT 'namecheap_free',
  ssl_provider TEXT NOT NULL DEFAULT 'letsencrypt_n8n',
  ssl_expires_at TEXT DEFAULT NULL,
  domain_expires_at TEXT DEFAULT NULL,
  uptime_status TEXT NOT NULL DEFAULT 'unknown' CHECK (uptime_status IN ('up', 'down', 'unknown')),
  last_checked_at TEXT DEFAULT NULL,
  admin_url TEXT DEFAULT '',
  vault_item_id TEXT DEFAULT '',
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sites_client ON sites(client_id);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_date TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('revenue', 'expense')),
  category TEXT NOT NULL DEFAULT 'other',
  description TEXT NOT NULL,
  amount REAL NOT NULL,
  client_id INTEGER REFERENCES clients(id),
  invoice_id INTEGER REFERENCES invoices(id),
  site_id INTEGER REFERENCES sites(id),
  payment_source TEXT NOT NULL DEFAULT 'other',
  is_billable INTEGER NOT NULL DEFAULT 0,
  billed_invoice_id INTEGER REFERENCES invoices(id),
  external_source_id TEXT UNIQUE,
  sheet_synced_at TEXT DEFAULT NULL,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(tx_date DESC);
CREATE INDEX IF NOT EXISTS idx_tx_type_cat ON transactions(type, category);
CREATE INDEX IF NOT EXISTS idx_tx_billable ON transactions(is_billable, billed_invoice_id);

CREATE TABLE IF NOT EXISTS email_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER REFERENCES invoices(id),
  to_emails TEXT NOT NULL,
  cc_emails TEXT DEFAULT '',
  subject TEXT NOT NULL,
  is_test_mode INTEGER NOT NULL DEFAULT 1,
  brevo_message_id TEXT DEFAULT '',
  http_status INTEGER DEFAULT 0,
  error_message TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
