import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(process.argv[2] ?? process.cwd());
if (fs.existsSync(path.join(root, ".env.local"))) throw new Error("La prueba requiere una copia aislada sin .env.local.");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-migration-017-"));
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
  db = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  db.exec("PRAGMA foreign_keys = ON");
  db.prepare(`INSERT INTO users (id, email, display_name, role, status, password_hash, created_at, updated_at)
    VALUES ('cliente', 'cliente@example.invalid', 'Cliente ficticio', 'cliente', 'activo', 'fixture', '2026-11-30T12:00:00.000Z', '2026-11-30T12:00:00.000Z')`).run();
  db.prepare(`INSERT INTO expedientes (id, folio, tramite, nivel_tension, habilitado, cliente_id, created_at, updated_at)
    VALUES ('expediente', 'FICTICIO-017', 'interconexion_fv_mt', 'MT', 1, 'cliente', '2026-11-30T12:00:00.000Z', '2026-11-30T12:00:00.000Z')`).run();
  for (let index = 0; index < 8; index += 1) {
    db.prepare(`INSERT INTO gates (id, expediente_id, gate_code, status, created_at)
      VALUES (?, 'expediente', ?, ?, '2026-11-30T12:00:00.000Z')`)
      .run(`g${index}`, `G${index}`, index === 0 ? "abierto" : "bloqueado");
  }
  db.close();
  db = undefined;

  migrate();
  db = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  const plazos = db.prepare("SELECT gate_code, dias_habiles FROM gate_plazos ORDER BY gate_code").all();
  const suma = plazos.reduce((total, row) => total + Number(row.dias_habiles), 0);
  check("Siembra los 8 plazos y suma 22", plazos.length === 8 && suma === 22);
  const festivos = db.prepare("SELECT fecha FROM dias_inhabiles ORDER BY fecha").all().map((row) => row.fecha);
  check("Calcula los festivos laborales de 2026 y 2027",
    festivos.length === 14 &&
    festivos.includes("2026-02-02") &&
    festivos.includes("2026-03-16") &&
    festivos.includes("2026-11-16") &&
    festivos.includes("2027-02-01") &&
    festivos.includes("2027-03-15") &&
    festivos.includes("2027-11-15"));
  const g0 = db.prepare("SELECT inicio_at, plazo_dias_habiles FROM gates WHERE expediente_id = 'expediente' AND gate_code = 'G0'").get();
  check("G0 insertado después de migrar queda pendiente sin inventar fecha",
    g0 !== undefined && g0.inicio_at === null && g0.plazo_dias_habiles === null);
  db.exec("PRAGMA foreign_keys = ON");
  const g1Invalid = (() => { try { db.prepare("INSERT INTO gate_plazos (gate_code, dias_habiles) VALUES ('G9', 3)").run(); return false; } catch { return true; } })();
  check("Valida códigos y rango de días", g1Invalid);
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la prueba de migración 017:", error);
} finally {
  db?.close();
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
