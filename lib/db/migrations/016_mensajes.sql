CREATE TABLE expediente_mensajes (
  id TEXT PRIMARY KEY,
  expediente_id TEXT NOT NULL REFERENCES expedientes(id),
  autor_id TEXT NOT NULL REFERENCES users(id),
  autor_rol TEXT NOT NULL CHECK (autor_rol IN ('cliente', 'coordinador_idc')),
  cuerpo TEXT NOT NULL CHECK (length(cuerpo) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL,
  leido_cliente_at TEXT,
  leido_idc_at TEXT
);

CREATE INDEX expediente_mensajes_expediente_created
  ON expediente_mensajes (expediente_id, created_at);

CREATE TRIGGER expediente_mensajes_no_delete
BEFORE DELETE ON expediente_mensajes
BEGIN
  SELECT RAISE(ABORT, 'Los mensajes no se pueden eliminar');
END;

CREATE TRIGGER expediente_mensajes_no_replace
BEFORE INSERT ON expediente_mensajes
WHEN EXISTS (SELECT 1 FROM expediente_mensajes WHERE id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'Los mensajes no se pueden reemplazar');
END;

CREATE TRIGGER expediente_mensajes_solo_lectura
BEFORE UPDATE ON expediente_mensajes
WHEN NEW.id IS NOT OLD.id
  OR NEW.expediente_id IS NOT OLD.expediente_id
  OR NEW.autor_id IS NOT OLD.autor_id
  OR NEW.autor_rol IS NOT OLD.autor_rol
  OR NEW.cuerpo IS NOT OLD.cuerpo
  OR NEW.created_at IS NOT OLD.created_at
  OR (OLD.leido_cliente_at IS NOT NULL AND NEW.leido_cliente_at IS NOT OLD.leido_cliente_at)
  OR (OLD.leido_idc_at IS NOT NULL AND NEW.leido_idc_at IS NOT OLD.leido_idc_at)
BEGIN
  SELECT RAISE(ABORT, 'Solo se permite marcar mensajes como leídos');
END;
