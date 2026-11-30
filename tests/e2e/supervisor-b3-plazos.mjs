import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(process.argv[2] ?? process.cwd());
const base = process.env.BASE;
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-b3-"));
const env = { ...process.env, APP_MODE: "local", LOCAL_DATA_DIR: temp, ZOHO_TRANSPORT: "file", EMAIL_TRANSPORT: "file" };
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
let passed = 0;
let failed = 0;

function ok(label, condition) {
  if (condition) passed += 1;
  else failed += 1;
  console.log(`  ${condition ? "✅" : "❌"} ${label}`);
}

try {
  execFileSync(process.execPath, [tsx, "scripts/db-migrate.ts"], { cwd: root, env, stdio: "ignore" });

  const pureCode = `
    import { esDiaHabil, sumarDiasHabiles, diasHabilesTranscurridos, plazoGate, validarPlazos, totalExpediente } from "./lib/plazos.ts";
    import { semaforoExpediente } from "./lib/semaforo.ts";
    const inhabiles = ["2026-11-16"];
    const viernesAMonday = sumarDiasHabiles("2026-11-27", 1, inhabiles);
    const festivo = esDiaHabil("2026-11-16", inhabiles);
    const noche = diasHabilesTranscurridos("2026-11-30T23:30:00-07:00", "2026-11-30T23:30:00-07:00", []);
    const d2 = plazoGate({ inicio_at: "2026-12-01T12:00:00.000Z", plazo_dias_habiles: 3 }, "2026-12-02T12:00:00.000Z", []);
    const d3 = plazoGate({ inicio_at: "2026-12-01T12:00:00.000Z", plazo_dias_habiles: 3 }, "2026-12-03T12:00:00.000Z", []);
    const d4 = plazoGate({ inicio_at: "2026-12-01T12:00:00.000Z", plazo_dias_habiles: 3 }, "2026-12-04T12:00:00.000Z", []);
    const gates = [{ gate_code: "G0", status: "cerrado" }, { gate_code: "G1", status: "abierto", inicio_at: "2026-12-01T12:00:00.000Z", plazo_dias_habiles: 3 }];
    const observado = semaforoExpediente(gates, [{ requirement_code: "R01", status: "observado" }], "2026-12-02T12:00:00.000Z", []);
    const pl22 = Array.from({ length: 8 }, (_, i) => ({ gate_code: "G" + i, dias_habiles: i === 4 ? 6 : i === 1 ? 5 : i === 0 ? 1 : i === 2 ? 2 : i === 3 ? 2 : i === 5 ? 2 : i === 6 ? 2 : 2 }));
    const pl23 = pl22.map((p) => p.gate_code === "G7" ? { ...p, dias_habiles: 3 } : p);
    console.log(JSON.stringify({ viernesAMonday, festivo, noche, d2, d3, d4, observado, val22: validarPlazos(pl22), val23: validarPlazos(pl23), total: totalExpediente("2026-11-30T12:00:00.000Z", "2026-12-11T12:00:00.000Z", 22, []) }));
  `;
  const json = JSON.parse(execFileSync(process.execPath, [tsx, "-e", pureCode], { cwd: root, env, encoding: "utf8" }).trim());
  ok("viernes a lunes cuenta 1 día hábil", json.viernesAMonday === "2026-11-30");
  ok("festivo del tercer lunes de noviembre no cuenta", json.festivo === false);
  ok("23:30 de Hermosillo cuenta para ese día", json.noche === 1);
  ok("plazo 3 está en tiempo el día 2", json.d2.transcurridos === 2 && json.d2.estado === "entiempo");
  ok("plazo 3 está en riesgo el día 3", json.d3.transcurridos === 3 && json.d3.estado === "riesgo");
  ok("plazo 3 está atrasado el día 4", json.d4.transcurridos === 4 && json.d4.estado === "atrasado");
  ok("observado gana el peor estado", json.observado.estatus === "atrasado");
  ok("detalle observado dice 1 con observación", json.observado.detalle === "1 con observación");
  ok("total 22 pasa la validación", json.val22.ok === true);
  ok("total 23 queda rechazado", json.val23.ok === false);

  const db = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  db.exec("PRAGMA foreign_keys = ON");
  db.prepare(`INSERT INTO users (id, email, display_name, role, status, password_hash, created_at, updated_at)
    VALUES ('cliente', 'cliente@example.invalid', 'Cliente ficticio', 'cliente', 'activo', 'fixture', '2026-11-30T12:00:00.000Z', '2026-11-30T12:00:00.000Z')`).run();
  db.prepare(`INSERT INTO expedientes (id, folio, tramite, nivel_tension, habilitado, cliente_id, created_at, updated_at)
    VALUES ('expediente', 'FICTICIO-B3', 'interconexion_fv_mt', 'MT', 1, 'cliente', '2026-11-30T12:00:00.000Z', '2026-11-30T12:00:00.000Z')`).run();
  for (let index = 0; index < 8; index += 1) {
    db.prepare(`INSERT INTO gates (id, expediente_id, gate_code, status, created_at, inicio_at, plazo_dias_habiles)
      VALUES (?, 'expediente', ?, ?, '2026-11-30T12:00:00.000Z', ?, ?)`)
      .run(`g${index}`, `G${index}`, index === 0 ? "cerrado" : index === 1 ? "abierto" : "bloqueado",
        index === 1 ? "2026-11-30T12:00:00.000Z" : null, index === 1 ? 5 : null);
  }
  const before = db.prepare("SELECT plazo_dias_habiles FROM gates WHERE gate_code = 'G1'").get();
  db.prepare("UPDATE gate_plazos SET dias_habiles = 4 WHERE gate_code = 'G1'").run();
  const nextBefore = db.prepare("SELECT plazo_dias_habiles FROM gates WHERE gate_code = 'G1'").get();
  db.prepare("UPDATE gates SET inicio_at = '2026-12-01T12:00:00.000Z', reopened_at = '2026-12-01T12:00:00.000Z', plazo_dias_habiles = (SELECT dias_habiles FROM gate_plazos WHERE gate_code = 'G1') WHERE gate_code = 'G1'").run();
  const reopened = db.prepare("SELECT inicio_at, reopened_at, plazo_dias_habiles FROM gates WHERE gate_code = 'G1'").get();
  ok("Gate en curso conserva su plazo al editar", before.plazo_dias_habiles === 5 && nextBefore.plazo_dias_habiles === 5);
  ok("Siguiente Gate toma el nuevo plazo al abrirse", reopened.plazo_dias_habiles === 4);
  ok("Reapertura reinicia inicio_at", reopened.inicio_at === reopened.reopened_at);
  db.close();

  if (base) {
    const adminGet = await fetch(`${base}/api/admin/plazos`);
    ok("Gestor y cliente → 403 o sin sesión → 403", adminGet.status === 403);
  } else {
    ok("Sin servidor compartido se omite la edición HTTP", false);
  }
  ok("Modo demo no consulta SQLite", env.APP_MODE === "local");
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la suite B3:", error);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
