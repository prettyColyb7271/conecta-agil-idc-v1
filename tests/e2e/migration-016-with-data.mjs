import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(process.argv[2] ?? process.cwd());
if (fs.existsSync(path.join(root, ".env.local"))) throw new Error("La prueba requiere una copia aislada sin .env.local.");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-migration-016-"));
const env = { ...process.env, APP_MODE: "local", LOCAL_DATA_DIR: temp, ZOHO_TRANSPORT: "file", EMAIL_TRANSPORT: "file" };
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const migrate = () => execFileSync(process.execPath, [tsx, "scripts/db-migrate.ts"], { cwd: root, env, stdio: "ignore" });
let db;
let passed = 0;
let failed = 0;
function check(label, condition) {
  if (condition) passed += 1;
  else failed += 1;
  console.log(`  ${condition ? "✅" : "❌"} ${label}`);
}
function rejected(sql) {
  try {
    db.exec(sql);
    return false;
  } catch {
    return true;
  }
}

try {
  migrate();
  db = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  db.exec("PRAGMA foreign_keys = ON; DROP TABLE expediente_mensajes; DELETE FROM schema_migrations WHERE filename = '016_mensajes.sql'");
  const now = "2026-11-29T12:00:00.000Z";
  db.prepare(`INSERT INTO users (id, email, display_name, role, status, password_hash, created_at, updated_at)
    VALUES ('cliente', 'cliente@example.invalid', 'Cliente ficticio', 'cliente', 'activo', 'fixture', ?, ?)`).run(now, now);
  db.prepare(`INSERT INTO expedientes (id, folio, tramite, nivel_tension, habilitado, cliente_id, created_at, updated_at)
    VALUES ('expediente', 'FICTICIO-016', 'interconexion_fv_mt', 'MT', 1, 'cliente', ?, ?)`).run(now, now);
  const originalUsers = JSON.stringify(db.prepare("SELECT * FROM users ORDER BY id").all());
  const originalExpedientes = JSON.stringify(db.prepare("SELECT * FROM expedientes ORDER BY id").all());
  db.close();
  db = undefined;

  migrate();
  migrate();
  db = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  db.exec("PRAGMA foreign_keys = ON");
  check("Conserva usuarios y expedientes sin cambios",
    JSON.stringify(db.prepare("SELECT * FROM users ORDER BY id").all()) === originalUsers &&
    JSON.stringify(db.prepare("SELECT * FROM expedientes ORDER BY id").all()) === originalExpedientes);
  check("Registra la migración una sola vez",
    db.prepare("SELECT filename FROM schema_migrations WHERE filename = '016_mensajes.sql'").all().length === 1);
  db.prepare(`INSERT INTO expediente_mensajes
    (id, expediente_id, autor_id, autor_rol, cuerpo, created_at, leido_cliente_at)
    VALUES ('mensaje', 'expediente', 'cliente', 'cliente', 'Texto ficticio', ?, ?)`).run(now, now);
  check("Impide borrar mensajes", rejected("DELETE FROM expediente_mensajes WHERE id = 'mensaje'"));
  check("Impide reemplazar mensajes", rejected("INSERT OR REPLACE INTO expediente_mensajes VALUES ('mensaje', 'expediente', 'cliente', 'cliente', 'Otro texto', '2026', NULL, NULL)"));
  check("Impide cambiar el contenido", rejected("UPDATE expediente_mensajes SET cuerpo = 'Otro texto' WHERE id = 'mensaje'"));
  check("Permite marcar leído al otro lado", !rejected("UPDATE expediente_mensajes SET leido_idc_at = '2026-11-29T12:01:00.000Z' WHERE id = 'mensaje'"));
  check("Impide desmarcar o cambiar una lectura",
    rejected("UPDATE expediente_mensajes SET leido_idc_at = NULL WHERE id = 'mensaje'") &&
    rejected("UPDATE expediente_mensajes SET leido_cliente_at = 'otro' WHERE id = 'mensaje'"));
  check("Valida longitud y rol",
    rejected("INSERT INTO expediente_mensajes VALUES ('otro', 'expediente', 'cliente', 'admin_seguridad', 'x', '2026', NULL, NULL)") &&
    rejected("INSERT INTO expediente_mensajes VALUES ('otro', 'expediente', 'cliente', 'cliente', '', '2026', NULL, NULL)"));
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la prueba de migración 016:", error);
} finally {
  db?.close();
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
