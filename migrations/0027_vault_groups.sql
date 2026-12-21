-- Persistent custom Vault groups so humans can create empty groups and remove groups cleanly
CREATE TABLE IF NOT EXISTS vault_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  is_inactive INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
