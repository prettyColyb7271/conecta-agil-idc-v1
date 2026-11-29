import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(process.argv[2] ?? process.cwd());
if (fs.existsSync(path.join(root, ".env.local"))) throw new Error("La prueba requiere una copia aislada sin .env.local.");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-migration-015-"));
const databasePath = path.join(temp, "conecta-agil.sqlite");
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

try {
  migrate();
  db = new DatabaseSync(databasePath);
  db.exec("DROP TABLE zoho_crm_contact_sync; DELETE FROM schema_migrations WHERE filename = '015_zoho_crm_contact_sync.sql'");
  const now = "2026-11-28T12:00:00.000Z";
  db.prepare(`INSERT INTO users (id, email, display_name, role, status, password_hash, created_at, updated_at)
    VALUES ('manager', 'manager@example.invalid', 'Gestor ficticio', 'coordinador_idc', 'activo', 'fixture', ?, ?)`).run(now, now);
  db.prepare(`INSERT INTO zoho_user_sync (user_id, zoho_user_id, status, updated_at)
    VALUES ('manager', '12345', 'sincronizado', ?)`).run(now);
  db.prepare(`INSERT INTO outbox (id, event_type, entity_type, entity_id, payload_json, status, attempts, created_at)
    VALUES ('outbox-fixture', 'usuario_zoho_alta', 'usuario', 'manager', '{"version":1,"userId":"manager"}', 'pendiente', 2, ?)`).run(now);
  const originalOutbox = JSON.stringify(db.prepare("SELECT * FROM outbox ORDER BY id").all());
  const originalSync = JSON.stringify(db.prepare("SELECT * FROM zoho_user_sync ORDER BY user_id").all());
  db.close();
  db = undefined;

  migrate();
  migrate();
  db = new DatabaseSync(databasePath);
  check("La migración 015 conserva las filas de outbox sin cambios",
    JSON.stringify(db.prepare("SELECT * FROM outbox ORDER BY id").all()) === originalOutbox);
  check("La migración 015 conserva el estado de Gestores sin cambios",
    JSON.stringify(db.prepare("SELECT * FROM zoho_user_sync ORDER BY user_id").all()) === originalSync);
  check("La migración 015 crea la tabla CRM y se registra una sola vez",
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'zoho_crm_contact_sync'").all().length === 1 &&
    db.prepare("SELECT filename FROM schema_migrations WHERE filename = '015_zoho_crm_contact_sync.sql'").all().length === 1);
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la prueba de migración 015:", error);
} finally {
  db?.close();
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`Migración 015: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
