-- Persistent group support and active/inactive toggle for Sites & SSL Registry
ALTER TABLE sites ADD COLUMN group_name TEXT NOT NULL DEFAULT '';
ALTER TABLE sites ADD COLUMN is_inactive INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS site_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  is_inactive INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Mark Bluefin Realty sites inactive by default
UPDATE sites SET is_inactive = 1 WHERE client_id = 1;
