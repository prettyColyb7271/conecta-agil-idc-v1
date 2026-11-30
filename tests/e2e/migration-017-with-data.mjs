import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(process.argv[2] ?? process.cwd());
if (fs.existsSync(path.join(root, ".env.local"))) throw new Error("La prueba requiere una copia aislada sin .env.local.");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-migration-017-"));
const migrations = path.join(temp, "lib", "db", "migrations");
const source = path.join(root, "lib", "db", "migrations");
fs.mkdirSync(migrations, { recursive: true });
for (const name of fs.readdirSync(source).filter((name) => /^\d+_.+\.sql$/.test(name) && name < "017_")) {
  fs.copyFileSync(path.join(source, name), path.join(migrations, name));
}
const env = { ...process.env, APP_MODE: "local", LOCAL_DATA_DIR: path.join(temp, "datos"), ZOHO_TRANSPORT: "file", EMAIL_TRANSPORT: "file" };
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const migrate = () => execFileSync(process.execPath, [tsx, "--tsconfig", path.join(root, "tsconfig.json"), path.join(root, "scripts", "db-migrate.ts")], { cwd: temp, env, stdio: "inherit" });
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
  db = new DatabaseSync(path.join(env.LOCAL_DATA_DIR, "conecta-agil.sqlite"));
  db.exec("PRAGMA foreign_keys = ON");
  check("El fixture empieza en esquema 016 sin columnas de 017",
    db.prepare("SELECT MAX(filename) AS version FROM schema_migrations").get().version.startsWith("016_") &&
    !db.prepare("PRAGMA table_info(gates)").all().some((column) => column.name === "inicio_at"));
  const created = "2026-11-02T12:00:00.000Z";
  db.prepare(`INSERT INTO users (id, email, display_name, role, status, password_hash, created_at, updated_at)
    VALUES ('cliente', 'cliente@example.invalid', 'Cliente ficticio', 'cliente', 'activo', 'fixture', ?, ?)`).run(created, created);
  db.prepare(`INSERT INTO expedientes (id, folio, tramite, nivel_tension, habilitado, cliente_id, created_at, updated_at)
    VALUES ('expediente', 'FICTICIO-017', 'interconexion_fv_mt', 'MT', 1, 'cliente', ?, ?)`).run(created, created);
  const insert = db.prepare(`INSERT INTO gates (id, expediente_id, gate_code, status, created_at, closed_at, reopened_at)
    VALUES (?, 'expediente', ?, ?, ?, ?, ?)`);
  const gates = [
    ["G0", "cerrado", "2026-11-03T12:00:00.000Z", null],
    ["G1", "cerrado", "2026-11-06T12:00:00.000Z", null],
    ["G2", "abierto", null, "2026-11-09T12:00:00.000Z"],
    ["G3", "bloqueado", null, null],
    ["G4", "bloqueado", null, null],
    ["G5", "bloqueado", null, null],
    ["G6", "bloqueado", null, null],
    ["G7", "bloqueado", null, null],
  ];
  for (const [code, status, closed, reopened] of gates) insert.run(code, code, status, created, closed, reopened);
  db.prepare(`INSERT INTO expedientes (id, folio, tramite, nivel_tension, habilitado, cliente_id, created_at, updated_at)
    VALUES ('otro', 'FICTICIO-017-OTRO', 'interconexion_fv_mt', 'MT', 1, 'cliente', ?, ?)`).run(created, created);
  db.prepare(`INSERT INTO gates (id, expediente_id, gate_code, status, created_at, reopened_at)
    VALUES ('otro-G0', 'otro', 'G0', 'abierto', ?, ?)`).run(created, "2026-11-10T12:00:00.000Z");
  const users = JSON.stringify(db.prepare("SELECT * FROM users ORDER BY id").all());
  const expedientes = JSON.stringify(db.prepare("SELECT * FROM expedientes ORDER BY id").all());
  const oldColumns = db.prepare("PRAGMA table_info(gates)").all().map(({ name }) => `"${name}"`).join(", ");
  const oldGates = JSON.stringify(db.prepare(`SELECT ${oldColumns} FROM gates ORDER BY id`).all());
  db.close();
  db = undefined;

  fs.copyFileSync(path.join(source, "017_gate_plazos.sql"), path.join(migrations, "017_gate_plazos.sql"));
  migrate();
  migrate();
  db = new DatabaseSync(path.join(env.LOCAL_DATA_DIR, "conecta-agil.sqlite"));
  check("Conserva usuarios, expedientes y todas las columnas anteriores de los Gates",
    JSON.stringify(db.prepare("SELECT * FROM users ORDER BY id").all()) === users &&
    JSON.stringify(db.prepare("SELECT * FROM expedientes ORDER BY id").all()) === expedientes &&
    JSON.stringify(db.prepare(`SELECT ${oldColumns} FROM gates ORDER BY id`).all()) === oldGates);
  const rows = db.prepare("SELECT gate_code, inicio_at, plazo_dias_habiles FROM gates WHERE expediente_id = 'expediente' ORDER BY gate_code").all();
  check("Backfill usa creación para G0 y cierre anterior para G1",
    rows[0].inicio_at === created && rows[1].inicio_at === "2026-11-03T12:00:00.000Z");
  check("Reapertura prevalece sobre cierre anterior y el Gate abierto recibe su plazo",
    rows[2].inicio_at === "2026-11-09T12:00:00.000Z" && rows[2].plazo_dias_habiles === 2);
  const reopenedG0 = db.prepare("SELECT inicio_at, plazo_dias_habiles FROM gates WHERE id = 'otro-G0'").get();
  check("G0 reabierto usa reapertura en vez de la creación del expediente",
    reopenedG0.inicio_at === "2026-11-10T12:00:00.000Z" && reopenedG0.plazo_dias_habiles === 1);
  check("No inventa fecha para Gates sin cierre anterior ni plazo para Gates no abiertos",
    rows.slice(3).every((row) => row.inicio_at === null && row.plazo_dias_habiles === null) &&
    rows.slice(0, 2).every((row) => row.plazo_dias_habiles === null));
  const plazos = db.prepare("SELECT gate_code, dias_habiles FROM gate_plazos ORDER BY gate_code").all();
  check("Siembra los ocho plazos correctos y suma 22",
    JSON.stringify(plazos.map((row) => row.dias_habiles)) === JSON.stringify([1, 5, 2, 2, 6, 2, 2, 2]));
  const festivos = db.prepare("SELECT fecha FROM dias_inhabiles ORDER BY fecha").all().map((row) => row.fecha);
  check("Calcula los 14 festivos de 2026 y 2027",
    festivos.length === 14 && ["2026-02-02", "2026-03-16", "2026-11-16", "2027-02-01", "2027-03-15", "2027-11-15"].every((date) => festivos.includes(date)));
  check("Registra 017 una sola vez", db.prepare("SELECT filename FROM schema_migrations WHERE filename = '017_gate_plazos.sql'").all().length === 1);
  check("No crea referencias inválidas", db.prepare("PRAGMA foreign_key_check").all().length === 0);
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la prueba de migración 017:", error);
} finally {
  db?.close();
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
