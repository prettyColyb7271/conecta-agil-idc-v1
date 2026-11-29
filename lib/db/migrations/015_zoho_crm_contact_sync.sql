CREATE TABLE zoho_crm_contact_sync (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  zoho_contact_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('sincronizado', 'pendiente', 'error', 'no_aplica')) DEFAULT 'no_aplica',
  last_error TEXT,
  synced_at TEXT,
  updated_at TEXT NOT NULL
);
