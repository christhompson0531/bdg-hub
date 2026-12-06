-- Company & Account Settings (editable in UI under Infrastructure -> Company Settings)
CREATE TABLE IF NOT EXISTS company_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  company_name TEXT NOT NULL DEFAULT 'Bootstrap Digital Group',
  legal_name TEXT NOT NULL DEFAULT '',
  tagline TEXT NOT NULL DEFAULT 'Cakeboot v2.0 by BDG',
  website TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  currency TEXT NOT NULL DEFAULT 'USD',
  billing_email TEXT NOT NULL DEFAULT '',
  outreach_email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  invoice_prefix TEXT NOT NULL DEFAULT 'INV-',
  payment_terms TEXT NOT NULL DEFAULT 'Net 30',
  payment_methods TEXT NOT NULL DEFAULT 'ACH, Zelle, Check, Square',
  default_tax_rate REAL NOT NULL DEFAULT 0,
  invoice_footer TEXT NOT NULL DEFAULT 'Thank you for your business.',
  outreach_daily_cap INTEGER NOT NULL DEFAULT 25,
  admin_display_name TEXT NOT NULL DEFAULT 'admin',
  admin_avatar_url TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO company_settings (id, company_name, tagline, timezone, currency, invoice_prefix, payment_terms, default_tax_rate, outreach_daily_cap, admin_display_name)
VALUES (1, 'Bootstrap Digital Group', 'Cakeboot v2.0 by BDG', 'America/Los_Angeles', 'USD', 'BDG-', 'Net 30', 0, 25, 'admin');
