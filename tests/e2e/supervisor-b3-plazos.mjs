import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(process.argv[2] ?? process.cwd());
if (fs.existsSync(path.join(root, ".env.local"))) throw new Error("La prueba requiere una copia aislada sin .env.local.");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-b3-"));
const port = 3221;
const base = `http://localhost:${port}`;
const env = { ...process.env, APP_MODE: "local", NEXT_PUBLIC_MODO: "local", LOCAL_DATA_DIR: temp,
  MFA_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  EMAIL_TRANSPORT: "file", RESEND_API_KEY: "", ZOHO_TRANSPORT: "file",
  ZOHO_CLIENT_ID: "", ZOHO_CLIENT_SECRET: "", ZOHO_REFRESH_TOKEN: "" };
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
let passed = 0;
let failed = 0;
let server;
let db;
function check(label, condition) {
  if (condition) passed += 1;
  else failed += 1;
  console.log(`  ${condition ? "✅" : "❌"} ${label}`);
}
class Session {
  cookies = {};
  async request(method, route, body) {
    const headers = { cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join("; ") };
    if (body !== undefined) { headers.origin = base; headers["content-type"] = "application/json"; }
    const response = await fetch(`${base}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const value of response.headers.getSetCookie()) {
      const [pair] = value.split(";");
      const i = pair.indexOf("=");
      if (pair.slice(i + 1)) this.cookies[pair.slice(0, i)] = pair.slice(i + 1);
      else delete this.cookies[pair.slice(0, i)];
    }
    const text = await response.text();
    let json;
    try { json = JSON.parse(text); } catch { json = null; }
    return { status: response.status, text, json };
  }
  get(route) { return this.request("GET", route); }
  post(route, body) { return this.request("POST", route, body); }
}
function totp(secret) {
  let bits = 0, buffer = 0;
  const bytes = [];
  for (const character of secret) {
    buffer = (buffer << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(character);
    bits += 5;
    if (bits >= 8) { bytes.push((buffer >>> (bits - 8)) & 255); bits -= 8; }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = crypto.createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
async function login(email) {
  const session = new Session();
  const response = await session.post("/api/auth/login", { email, password: "ConectaLocal-2026!" });
  if (response.status !== 200) throw new Error(`Login ficticio falló: ${email}: ${response.status}`);
  return session;
}

try {
  const code = `
    import { esDiaHabil, sumarDiasHabiles, diasHabilesTranscurridos, plazoGate } from "./lib/plazos.ts";
    import { semaforoExpediente } from "./lib/semaforo.ts";
    import { formatoFechaCorta } from "./lib/i18n/index.ts";
    const gate = (inicio, dias, hoy, inhabiles = []) => plazoGate({ inicio_at: inicio, plazo_dias_habiles: dias }, hoy, inhabiles);
    console.log(JSON.stringify({
      fechaEs: formatoFechaCorta("2026-11-02", "es"),
      fechaEn: formatoFechaCorta("2026-11-02", "en"),
      monday: sumarDiasHabiles("2026-11-27", 1, []),
      holiday: esDiaHabil("2026-11-16", ["2026-11-16"]),
      night: diasHabilesTranscurridos("2026-11-30T23:30:00-07:00", "2026-11-30T23:30:00-07:00", []),
      days: [2,3,4].map(d => gate("2026-12-01", 3, "2026-12-0" + d)),
      saturday1: gate("2026-11-28", 1, "2026-11-30"),
      sunday3: gate("2026-11-29", 3, "2026-12-02"),
      holiday1: gate("2026-11-16", 1, "2026-11-17", ["2026-11-16"]),
      observed: semaforoExpediente([{gate_code:"G1",status:"abierto",inicio_at:"2026-12-01",plazo_dias_habiles:3}], [{requirement_code:"R01",status:"observado"}], "2026-12-02", [])
    }));`;
  const pure = JSON.parse(execFileSync(process.execPath, [tsx, "-e", code], { cwd: root, env, encoding: "utf8" }).trim());
  check("Días inhábiles se localizan sin desplazar la fecha calendario",
    pure.fechaEs === "02/11/2026" && pure.fechaEn === "11/02/2026" &&
    /formatoFechaCorta\(item\.fecha, idioma\)/.test(fs.readFileSync(path.join(root, "components", "PlazosGateConfig.tsx"), "utf8")));
  check("Viernes a lunes suma un día hábil", pure.monday === "2026-11-30");
  check("El festivo sembrado no cuenta", pure.holiday === false);
  check("23:30 en Hermosillo pertenece al mismo día", pure.night === 1);
  check("Días 2, 3 y 4 producen en tiempo, riesgo y atraso",
    pure.days.map((d) => `${d.transcurridos}:${d.estado}`).join(",") === "2:entiempo,3:riesgo,4:atrasado");
  check("Inicio sábado con plazo 1 vence lunes", pure.saturday1.vence === "2026-11-30" && pure.saturday1.estado === "riesgo");
  check("Inicio domingo con plazo 3 vence miércoles", pure.sunday3.vence === "2026-12-02" && pure.sunday3.estado === "riesgo");
  check("Inicio festivo con plazo 1 vence el siguiente hábil", pure.holiday1.vence === "2026-11-17" && pure.holiday1.estado === "riesgo");
  check("Observación prevalece sobre plazo en tiempo", pure.observed.estatus === "atrasado" && pure.observed.detalle === "1 con observación");

  for (const script of ["db-migrate.ts", "db-seed.ts"]) {
    execFileSync(process.execPath, [tsx, path.join(root, "scripts", script)], { cwd: root, env, stdio: "ignore" });
  }
  db = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON");
  let serverOutput = "";
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });
  let ready = false;
  for (let i = 0; i < 100 && server.exitCode === null; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!ready) throw new Error(`Servidor B3 aislado no respondió: ${serverOutput.slice(-4000)}`);
  const manager = await login("coordinador.demo@example.invalid");
  const client = await login("cliente.demo@example.invalid");
  const admin = await login("seguridad.demo@example.invalid");
  const plazos = [1, 4, 3, 2, 6, 2, 2, 2].map((dias_habiles, i) => ({ gate_code: `G${i}`, dias_habiles, motivo: i === 1 ? "Ajuste ficticio" : "" }));
  const body = { action: "plazos", plazos };
  const managerGet = await manager.get("/api/admin/plazos");
  const clientGet = await client.get("/api/admin/plazos");
  const managerPost = await manager.post("/api/admin/plazos", body);
  const clientPost = await client.post("/api/admin/plazos", body);
  check("Gestor y cliente autenticados reciben 403 en GET y POST", [managerGet, clientGet, managerPost, clientPost].every((r) => r.status === 403));
  const begin = await admin.post("/api/auth/mfa", { action: "begin" });
  if (begin.status !== 200 || !begin.json?.secret) throw new Error("No se pudo iniciar MFA ficticio.");
  const confirm = await admin.post("/api/auth/mfa", { action: "confirm", code: totp(begin.json.secret) });
  if (confirm.status !== 200) throw new Error(`No se pudo confirmar MFA ficticio: ${confirm.status}`);
  const getPlazos = () => db.prepare("SELECT gate_code, dias_habiles, updated_by, updated_at FROM gate_plazos ORDER BY gate_code").all();
  const auditCount = () => db.prepare("SELECT count(*) AS n FROM audit_events WHERE event_type = 'plazos_gates_actualizados'").get().n;
  const before = getPlazos();
  const exp = db.prepare("SELECT id, folio FROM expedientes WHERE folio = 'IDC-DEMO-0001'").get();
  if (!exp) throw new Error("Falta expediente ficticio.");
  db.prepare("UPDATE expedientes SET privacy_accepted_at = ? WHERE id = ?").run(new Date().toISOString(), exp.id);
  const currentBefore = db.prepare("SELECT inicio_at, plazo_dias_habiles FROM gates WHERE expediente_id = ? AND gate_code = 'G0'").get(exp.id);
  const saved = await admin.post("/api/admin/plazos", body);
  const audit = db.prepare("SELECT metadata_json FROM audit_events WHERE event_type = 'plazos_gates_actualizados' ORDER BY rowid DESC LIMIT 1").get();
  const metadata = audit ? JSON.parse(audit.metadata_json) : {};
  check("Total 22 se guarda y audita antes, después y motivo",
    saved.status === 200 && saved.json?.total === 22 && metadata.antes?.G1 === 5 && metadata.despues?.G1 === 4 &&
    metadata.despues?.G2 === 3 && metadata.motivo?.G1 === "Ajuste ficticio");
  const after = getPlazos();
  const count = auditCount();
  const invalid = await admin.post("/api/admin/plazos", { ...body, plazos: plazos.map((p) => p.gate_code === "G7" ? { ...p, dias_habiles: 3 } : p) });
  check("Total 23 devuelve 400 sin modificar configuración ni bitácora",
    invalid.status === 400 && JSON.stringify(getPlazos()) === JSON.stringify(after) && auditCount() === count);
  db.prepare("UPDATE sessions SET mfa_recent_verified_at = ? WHERE user_id = (SELECT id FROM users WHERE email = ?)").run("2020-01-01T00:00:00.000Z", "seguridad.demo@example.invalid");
  const noMfa = await admin.post("/api/admin/plazos", body);
  check(`Admin con MFA expirado recibe 428 sin cambios (HTTP ${noMfa.status})`,
    noMfa.status === 428 && noMfa.json?.mfaRequired === true && JSON.stringify(getPlazos()) === JSON.stringify(after) && auditCount() === count);
  check("Gate en curso conserva inicio y plazo tras cambiar configuración",
    JSON.stringify(db.prepare("SELECT inicio_at, plazo_dias_habiles FROM gates WHERE expediente_id = ? AND gate_code = 'G0'").get(exp.id)) === JSON.stringify(currentBefore) &&
    before[1].dias_habiles === 5 && after[1].dias_habiles === 4);
  const closeG0 = await manager.post(`/api/expedientes/${exp.id}/gates`, { action: "close", gateCode: "G0" });
  const g0 = db.prepare("SELECT closed_at FROM gates WHERE expediente_id = ? AND gate_code = 'G0'").get(exp.id);
  const g1 = db.prepare("SELECT status, inicio_at, plazo_dias_habiles FROM gates WHERE expediente_id = ? AND gate_code = 'G1'").get(exp.id);
  check("La transición real abre G1 con fecha de cierre de G0 y plazo vigente", closeG0.status === 200 && g1.status === "abierto" && g1.inicio_at === g0.closed_at && g1.plazo_dias_habiles === 4);
  db.prepare("UPDATE expediente_requirements SET status = 'validado_idc' WHERE expediente_id = ?").run(exp.id);
  const closeG1 = await manager.post(`/api/expedientes/${exp.id}/gates`, { action: "close", gateCode: "G1" });
  const reopen = await manager.post(`/api/expedientes/${exp.id}/gates`, { action: "reopen", gateCode: "G1", reason: "Reproceso ficticio", requirementCodes: ["R01"] });
  const reopened = db.prepare("SELECT status, inicio_at, reopened_at, plazo_dias_habiles FROM gates WHERE expediente_id = ? AND gate_code = 'G1'").get(exp.id);
  check("Reapertura real reinicia reloj y conserva plazo vigente", closeG1.status === 200 && reopen.status === 200 && reopened.status === "abierto" &&
    reopened.inicio_at === reopened.reopened_at && reopened.plazo_dias_habiles === 4);
  db.prepare("UPDATE gates SET inicio_at = ? WHERE expediente_id = ? AND gate_code = 'G1'").run("2026-11-14T12:00:00.000Z", exp.id);
  const portal = await client.get("/portal");
  const portalText = portal.text.replace(/<!--.*?-->/g, "");
  check("Portal local muestra fecha objetivo con festivo y total configurado",
    portal.status === 200 && portalText.includes("20/11/2026") &&
    /Día \d+ de 22 días hábiles/.test(portalText) && portalText.includes("4.4 semanas"));
  const clienteId = db.prepare("SELECT id FROM users WHERE email = 'cliente.demo@example.invalid'").get().id;
  const alta = await manager.post("/api/expedientes", { clienteId, habilitado: true });
  const nuevoId = alta.json?.expediente?.id;
  const nuevoGates = nuevoId ? db.prepare("SELECT gate_code, status, inicio_at, plazo_dias_habiles FROM gates WHERE expediente_id = ? ORDER BY gate_code").all(nuevoId) : [];
  const nuevoG0 = nuevoGates.find((g) => g.gate_code === "G0");
  const plazoG0 = db.prepare("SELECT dias_habiles FROM gate_plazos WHERE gate_code = 'G0'").get().dias_habiles;
  const nuevoCreado = nuevoId ? db.prepare("SELECT created_at FROM expedientes WHERE id = ?").get(nuevoId).created_at : "";
  check("Alta por la API del gestor abre G0 con inicio del alta y plazo configurado",
    alta.status === 201 && nuevoG0?.status === "abierto" && nuevoG0.inicio_at === nuevoCreado && nuevoG0.plazo_dias_habiles === plazoG0 &&
    nuevoGates.filter((g) => g.gate_code !== "G0").every((g) => g.status === "bloqueado" && g.inicio_at === null && g.plazo_dias_habiles === null));
  const semaforoCode = `
    import { plazoGate, sumarDiasHabiles } from "./lib/plazos.ts";
    import { semaforoExpediente } from "./lib/semaforo.ts";
    const gate = JSON.parse(process.argv[1]);
    const gates = [{ gate_code: "G0", status: "abierto", inicio_at: gate.inicio_at, plazo_dias_habiles: gate.plazo_dias_habiles }];
    const vence = plazoGate(gates[0], gate.inicio_at, []).vence;
    const siguiente = sumarDiasHabiles(vence, 1, []);
    console.log(JSON.stringify({
      enTiempo: semaforoExpediente(gates, [], new Date(new Date(gate.inicio_at).getTime() - 86400000), []),
      venceHoy: semaforoExpediente(gates, [], vence, []),
      atrasado: semaforoExpediente(gates, [], siguiente, []),
    }));`;
  const sem = nuevoG0 ? JSON.parse(execFileSync(process.execPath, [tsx, "-e", semaforoCode, JSON.stringify(nuevoG0)], { cwd: root, env, encoding: "utf8" }).trim()) : {};
  check("Semáforo del expediente nuevo pasa a «Vence hoy» y luego a atrasado al avanzar hoy",
    sem.venceHoy?.detalle === "Vence hoy" && sem.venceHoy?.estatus === "riesgo" &&
    sem.atrasado?.estatus === "atrasado" && /1 día hábil de atraso/.test(sem.atrasado?.detalle ?? ""));
  const page = await admin.get("/admin/configuracion");
  const clientName = db.prepare("SELECT display_name FROM users WHERE email = 'cliente.demo@example.invalid'").get().display_name;
  check("Configuración admin no expone folio ni nombre del cliente ficticio", page.status === 200 && !page.text.includes(exp.folio) && !page.text.includes(clientName));
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la suite B3:", error);
} finally {
  db?.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
  }
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
