-- Project / Client conversation & activity notes (replaces legacy Cakeboot Conversations)
CREATE TABLE IF NOT EXISTS client_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  author TEXT NOT NULL DEFAULT 'Admin',
  author_role TEXT NOT NULL DEFAULT 'admin',
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_client_notes_client ON client_notes (client_id, created_at DESC);
