CREATE TABLE outbox_new (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('expediente', 'usuario')),
  entity_id TEXT NOT NULL,
  expediente_id TEXT REFERENCES expedientes(id),
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pendiente', 'enviando', 'enviado', 'fallido')) DEFAULT 'pendiente',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  last_attempt_at TEXT,
  zoho_id TEXT,
  created_at TEXT NOT NULL,
  CHECK (
    (entity_type = 'expediente' AND expediente_id IS NOT NULL AND entity_id = expediente_id)
    OR (entity_type = 'usuario' AND expediente_id IS NULL)
  )
);

INSERT INTO outbox_new (
  id, event_type, entity_type, entity_id, expediente_id, payload_json,
  status, attempts, last_error, last_attempt_at, zoho_id, created_at
)
SELECT
  id, event_type, 'expediente', expediente_id, expediente_id, payload_json,
  status, attempts, last_error, last_attempt_at, zoho_id, created_at
FROM outbox;

DROP TABLE outbox;
ALTER TABLE outbox_new RENAME TO outbox;

CREATE INDEX idx_outbox_status_created ON outbox(status, created_at);
CREATE INDEX idx_outbox_expediente_created ON outbox(expediente_id, created_at);
CREATE INDEX idx_outbox_entity_created ON outbox(entity_type, entity_id, created_at);

CREATE TABLE zoho_user_sync (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  zoho_user_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('sincronizado', 'pendiente', 'error', 'no_aplica')) DEFAULT 'no_aplica',
  last_error TEXT,
  synced_at TEXT,
  updated_at TEXT NOT NULL
);
