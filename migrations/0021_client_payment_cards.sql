CREATE TABLE IF NOT EXISTS client_payment_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  card_label TEXT NOT NULL DEFAULT '',
  brand TEXT NOT NULL DEFAULT 'Visa',
  cardholder_name TEXT NOT NULL DEFAULT '',
  last4 TEXT NOT NULL DEFAULT '',
  exp_month INTEGER NOT NULL,
  exp_year INTEGER NOT NULL,
  billing_zip TEXT NOT NULL DEFAULT '',
  is_default INTEGER NOT NULL DEFAULT 0,
  card_number_enc TEXT NOT NULL DEFAULT '',
  cvv_enc TEXT NOT NULL DEFAULT '',
  has_full_number INTEGER NOT NULL DEFAULT 0,
  has_cvv INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_client_payment_cards_client ON client_payment_cards (client_id, is_default DESC, id DESC);
