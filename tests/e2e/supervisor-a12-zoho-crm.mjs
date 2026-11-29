import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";

const root = path.resolve(process.argv[2] ?? process.cwd());
if (fs.existsSync(path.join(root, ".env.local"))) throw new Error("La prueba requiere una copia aislada sin .env.local.");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-a12-crm-"));
const dataDir = path.join(temp, "data");
const databasePath = path.join(dataDir, "conecta-agil.sqlite");
const guard = path.join(temp, "deny-external.cjs");
const egressLog = path.join(temp, "egress.log");
const port = 3217;
const base = `http://localhost:${port}`;
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const projectScopes = ["ZohoProjects.portals.READ", "ZohoProjects.projects.READ", "ZohoProjects.tasks.ALL",
  "ZohoProjects.users.READ", "ZohoProjects.users.CREATE", "ZohoProjects.users.DELETE"];
const crmScope = "ZohoCRM.modules.contacts.ALL";
const contacts = new Map();
const calls = [];
let scopes = projectScopes;
let rateLimited = false;
let simulator;
let server;
let browser;
let pass = 0;
let fail = 0;

function ok(name, condition) {
  if (condition) pass += 1;
  else fail += 1;
  console.log(`  ${condition ? "✅" : "❌"} ${name}`);
}

function db(operation) {
  const database = new DatabaseSync(databasePath);
  database.exec("PRAGMA busy_timeout = 5000;");
  try { return operation(database); } finally { database.close(); }
}

function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let buffer = 0;
  const bytes = [];
  for (const char of secret) {
    buffer = (buffer << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) { bytes.push((buffer >>> (bits - 8)) & 255); bits -= 8; }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = crypto.createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

class Session {
  cookies = {};
  async request(method, route, body) {
    const headers = { origin: base };
    if (Object.keys(this.cookies).length) headers.cookie = Object.entries(this.cookies).map(([key, value]) => `${key}=${value}`).join("; ");
    if (body !== undefined) headers["content-type"] = "application/json";
    const response = await fetch(`${base}${route}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(";")[0];
      const index = pair.indexOf("=");
      if (pair.slice(index + 1)) this.cookies[pair.slice(0, index)] = pair.slice(index + 1);
      else delete this.cookies[pair.slice(0, index)];
    }
    const text = await response.text();
    let json;
    try { json = JSON.parse(text); } catch { json = undefined; }
    return { status: response.status, json, text };
  }
  get(route) { return this.request("GET", route); }
  post(route, body) { return this.request("POST", route, body); }
  patch(route, body) { return this.request("PATCH", route, body); }
}

async function waitFor(check) {
  const until = Date.now() + 10_000;
  while (Date.now() < until) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

async function startSimulator() {
  simulator = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("utf8");
    const pathname = new URL(request.url, "http://127.0.0.1").pathname;
    calls.push({ path: pathname, method: request.method, body });
    response.setHeader("content-type", "application/json");
    const send = (value) => response.end(JSON.stringify(value));
    if (pathname === "/accounts/oauth/v2/token") {
      const form = new URLSearchParams(body);
      if (form.get("grant_type") === "authorization_code") return send({ refresh_token: "SIMULATOR_REFRESH", scope: scopes.join(",") });
      return send({ access_token: "SIMULATOR_ACCESS", expires_in: 3600 });
    }
    if (pathname === "/restapi/portals/") return send({ portals: [{ id: "1001", name: "Portal ficticio" }] });
    if (pathname === "/restapi/portal/1001/projects/") return send({ projects: [{ id: "2002", name: "Proyecto ficticio" }] });
    if (pathname === "/restapi/portal/1001/projects/2002/") return send({ projects: [{ id: "2002", name: "Proyecto ficticio" }] });
    if (/^\/restapi\/portal\/1001\/projects\/2002\/tasks\/(?:\d+\/)?$/.test(pathname)) {
      return send({ tasks: [{ id: String(8000 + calls.length) }] });
    }
    const crm = pathname.match(/^\/crm\/v7\/Contacts\/(upsert|\d+)(?:\/actions\/(add_tags|remove_tags))?$/);
    if (crm) {
      if (request.headers.authorization !== "Zoho-oauthtoken SIMULATOR_ACCESS") {
        response.statusCode = 401;
        return send({ code: "INVALID_TOKEN" });
      }
      if (rateLimited) { response.statusCode = 429; return send({ code: "API_LIMIT_EXCEEDED" }); }
      const payload = JSON.parse(body);
      let id = crm[1];
      if (crm[2]) {
        const contact = contacts.get(id);
        if (!contact) { response.statusCode = 404; return send({ code: "INVALID_DATA" }); }
        contact.tagged = crm[2] === "add_tags";
      } else {
        const record = payload.data[0];
        if (id === "upsert") {
          id = [...contacts].find(([, contact]) => contact.record.Email === record.Email)?.[0] ?? String(9000 + contacts.size);
        }
        const previous = contacts.get(id);
        contacts.set(id, { record, tagged: previous?.tagged ?? false });
      }
      return send({ data: [{ code: "SUCCESS", ...(crm[2] ? {} : { status: "success" }), details: { id } }] });
    }
    response.statusCode = 404;
    return send({ code: "NOT_FOUND" });
  });
  await new Promise((resolve) => simulator.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${simulator.address().port}`;
}

try {
  fs.mkdirSync(dataDir, { recursive: true });
  const simulatorBase = await startSimulator();
  fs.writeFileSync(guard, `
const fs = require("node:fs");
const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const allowed = new URL(process.env.A12_SIMULATOR);
  if (url.origin !== allowed.origin) {
    fs.appendFileSync(process.env.A12_EGRESS_LOG, url.origin + "\\n");
    throw new Error("A12 blocked unexpected network access");
  }
  return original(input, init);
};
`);
  const env = {
    ...process.env, APP_MODE: "local", NEXT_PUBLIC_MODO: "local", LOCAL_DATA_DIR: dataDir,
    MFA_ENCRYPTION_KEY: "a1".repeat(32), MFA_ENCRYPTION_KEY_ANTERIOR: "", MFA_REQUIRED_ROLES: "admin_seguridad",
    EMAIL_TRANSPORT: "file", RESEND_API_KEY: "", ZOHO_TRANSPORT: "file",
    ZOHO_CLIENT_ID: "", ZOHO_CLIENT_SECRET: "", ZOHO_REFRESH_TOKEN: "",
    CI: "true", __NEXT_AGENT_UPGRADE: "security", NEXT_TELEMETRY_DISABLED: "1",
    ZOHO_ACCOUNTS_URL: `${simulatorBase}/accounts`, ZOHO_PROJECTS_API_URL: simulatorBase, ZOHO_CRM_API_URL: simulatorBase,
    A12_SIMULATOR: simulatorBase, A12_EGRESS_LOG: egressLog,
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require "${guard.replaceAll("\\", "\\\\")}"`.trim(),
  };
  const buildModeFile = path.join(root, ".build-mode");
  if (!fs.existsSync(buildModeFile) || fs.readFileSync(buildModeFile, "utf8").trim() !== "local") {
    for (const args of [[tsx, "scripts/write-build-mode.ts"], [path.join(root, "node_modules", "next", "dist", "bin", "next"), "build"]]) {
      const result = spawnSync(process.execPath, args, { cwd: root, env, encoding: "utf8", timeout: 180_000 });
      if (result.status !== 0) throw new Error(`No se pudo compilar el modo local: ${(result.stderr || result.stdout || "").slice(-1600)}`);
    }
  }
  for (const script of ["scripts/db-migrate.ts", "scripts/db-seed.ts"]) {
    const result = spawnSync(process.execPath, [tsx, script], { cwd: root, env, encoding: "utf8", timeout: 60_000 });
    if (result.status !== 0) throw new Error(`Preparación ficticia falló: ${script}: ${result.stderr}`);
  }
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)],
    { cwd: root, env, stdio: "ignore" });
  const ready = await waitFor(() => server.exitCode === null && fetch(`${base}/api/health`).then((response) => response.ok).catch(() => false));
  if (!ready) throw new Error("No inició el servidor aislado de A12.");
  const login = async (email) => {
    const session = new Session();
    const response = await session.post("/api/auth/login", { email, password: "ConectaLocal-2026!" });
    if (response.status !== 200) throw new Error("No inició sesión una cuenta ficticia.");
    return session;
  };
  const admin = await login("seguridad.demo@example.invalid");
  const manager = await login("coordinador.demo@example.invalid");
  const client = await login("cliente.demo@example.invalid");
  const started = await admin.post("/api/auth/mfa", { action: "begin" });
  if (started.status !== 200 || !started.json?.secret) throw new Error("No se pudo preparar MFA ficticio.");
  const secret = started.json.secret;
  const oldStep = Math.floor(Date.now() / 30_000);
  while (Math.floor(Date.now() / 30_000) === oldStep) await new Promise((resolve) => setTimeout(resolve, 150));
  if ((await admin.post("/api/auth/mfa", { action: "confirm", code: totp(secret) })).status !== 200) throw new Error("No se pudo confirmar MFA ficticio.");
  const post = (action, values = {}) => admin.post("/api/admin/integraciones", { action, ...values });
  const connect = () => post("zoho_connect", { clientId: "SIMULATOR_CLIENT", clientSecret: "SIMULATOR_SECRET", code: "SIMULATOR_CODE", dataCenter: "com" });
  const activateProjects = async () => {
    const tested = await post("zoho_test", { portalId: "1001", projectId: "2002" });
    const activated = await post("zoho_transport", { transport: "api", confirmed: true });
    if (tested.status !== 200 || activated.status !== 200) throw new Error("No se pudo activar Projects simulado.");
  };
  const firstConnect = await connect();
  await activateProjects();
  const missing = await post("zoho_crm_sync", { enabled: true });
  const configuration = (await admin.get("/api/admin/integraciones")).json?.configuration;
  ok("Projects permanece conectado con permisos existentes; CRM queda bloqueado",
    firstConnect.status === 200 && configuration?.zoho?.canEnableApi === true &&
    configuration.zoho.canEnableCrmSync === false && missing.status === 400 && missing.json?.error === "Faltan permisos: reconecta Zoho");
  ok("Gestor y Cliente reciben 403 en Integraciones y Cuentas",
    (await manager.get("/api/admin/integraciones")).status === 403 &&
    (await client.get("/api/admin/integraciones")).status === 403 &&
    (await manager.get("/api/admin/users")).status === 403 &&
    (await client.get("/api/admin/users")).status === 403);
  const fixture = db((database) => database.prepare("SELECT id, cliente_id FROM expedientes WHERE folio = 'IDC-DEMO-0001'").get());
  if (!fixture) throw new Error("No existe el expediente ficticio.");
  const createdAt = new Date(Date.now() - 180_000).toISOString();
  const tasks = Array.from({ length: 8 }, (_, index) => ({
    gate: index + 1, label: `Gate ${index + 1}`, status: "Pendiente", openedAt: null, closedAt: null,
    responsible: "A11 Gestor Uno", subtasks: [],
  }));
  const snapshot = { version: 1, eventType: "reasignacion_responsable", folio: "IDC-DEMO-0001",
    createdAt, responsible: "A11 Gestor Uno", tasks };
  db((database) => database.prepare(`INSERT INTO outbox
    (id, event_type, entity_type, entity_id, expediente_id, payload_json, status, attempts, created_at)
    VALUES ('a12-project-baseline', 'reasignacion_responsable', 'expediente', ?, ?, ?, 'pendiente', 0, ?)`)
    .run(fixture.id, fixture.id, JSON.stringify(snapshot), createdAt));
  const projectRetry = await admin.post("/api/admin/integraciones", { id: "a12-project-baseline" });
  const projectCalls = calls.filter((call) => call.path.includes("/tasks/"));
  const expectedBodies = tasks.map((task) => new URLSearchParams({
    name: `IDC-DEMO-0001 - ${task.label}`,
    description: "Folio: IDC-DEMO-0001\nEstado: Pendiente\nResponsable: A11 Gestor Uno",
    percent_complete: "0",
  }).toString());
  ok("Con CRM apagado Projects envía los ocho cuerpos de referencia sin cambios",
    projectRetry.status === 200 && projectCalls.length === 8 &&
    projectCalls.every((call, index) => call.body === expectedBodies[index]));
  const acceptedOff = await client.post(`/api/expedientes/${fixture.id}/privacy`, { version: "0.2-borrador" });
  const countOff = db((database) => database.prepare("SELECT COUNT(*) AS n FROM outbox WHERE event_type LIKE 'contacto_crm_%'").get().n);
  ok("Con CRM apagado la aceptación no encola ni envía contactos", acceptedOff.status === 200 && countOff === 0 && !calls.some((call) => call.path.startsWith("/crm/")));
  db((database) => database.prepare("UPDATE expedientes SET privacy_accepted_version = '0.1-borrador' WHERE id = ?").run(fixture.id));
  scopes = [...projectScopes, crmScope];
  if ((await connect()).status !== 200) throw new Error("No se pudo conectar CRM simulado.");
  await activateProjects();
  const adminId = db((database) => database.prepare("SELECT id FROM users WHERE email = 'seguridad.demo@example.invalid'").get().id);
  db((database) => database.prepare("UPDATE sessions SET mfa_recent_verified_at = NULL WHERE user_id = ?").run(adminId));
  const withoutMfa = await post("zoho_crm_sync", { enabled: true });
  const previousStep = Math.floor(Date.now() / 30_000);
  while (Math.floor(Date.now() / 30_000) === previousStep) await new Promise((resolve) => setTimeout(resolve, 150));
  const enabled = await post("zoho_crm_sync", { enabled: true, oneAuthCode: totp(secret) });
  ok("Cambiar el interruptor requiere MFA reciente", withoutMfa.status === 428 && enabled.status === 200);
  const noConsent = await admin.post("/api/admin/users", { action: "sync_crm", userId: fixture.cliente_id });
  ok("No se envía un cliente sin consentimiento vigente", noConsent.status === 409 && contacts.size === 0);
  contacts.set("9000", { record: { Email: "cliente.demo@example.invalid" }, tagged: false });
  const accepted = await client.post(`/api/expedientes/${fixture.id}/privacy`, { version: "0.2-borrador" });
  const synced = await waitFor(() => db((database) => database.prepare("SELECT * FROM zoho_crm_contact_sync WHERE user_id = ? AND status = 'sincronizado'").get(fixture.cliente_id)));
  const firstCrmCall = calls.find((call) => call.path.endsWith("/Contacts/upsert"));
  const firstBody = firstCrmCall && JSON.parse(firstCrmCall.body);
  const allowed = new Set(["First_Name", "Last_Name", "Email", "Phone", "Description"]);
  const record = firstBody?.data?.[0];
  ok("La aceptación envía solo campos autorizados mediante upsert por correo",
    accepted.status === 200 && synced && record && Object.keys(record).every((key) => allowed.has(key)) &&
    JSON.stringify(firstBody.duplicate_check_fields) === '["Email"]' && contacts.size === 1 && synced.zoho_contact_id === "9000" &&
    !/rfc|ine|data_json|raz[oó]n.social/i.test(JSON.stringify(firstBody)) && record.Description.includes("IDC-DEMO-0001"));
  db((database) => database.prepare("UPDATE zoho_crm_contact_sync SET zoho_contact_id = NULL WHERE user_id = ?").run(fixture.cliente_id));
  const manual = await admin.post("/api/admin/users", { action: "sync_crm", userId: fixture.cliente_id });
  const second = await waitFor(() => calls.filter((call) => call.path.endsWith("/Contacts/upsert")).length >= 2 &&
    db((database) => database.prepare("SELECT status FROM zoho_crm_contact_sync WHERE user_id = ?").get(fixture.cliente_id)?.status === "sincronizado"));
  ok("Dos upserts por el mismo correo no duplican el contacto", manual.status === 200 && second && contacts.size === 1);
  const phoneUpdate = await client.patch("/api/account/contact", { telefono: "6621234567" });
  const updated = await waitFor(() => [...contacts.values()][0]?.record.Phone === "6621234567");
  ok("El cambio de teléfono actualiza el contacto existente", phoneUpdate.status === 200 && updated && contacts.size === 1);
  const deactivated = await admin.post("/api/admin/users", { action: "deactivate", userId: fixture.cliente_id, reason: "Prueba ficticia" });
  const tagged = await waitFor(() => [...contacts.values()][0]?.tagged === true);
  ok("La baja agrega la etiqueta y conserva el contacto", deactivated.status === 200 && tagged && contacts.size === 1);
  const reactivated = await admin.post("/api/admin/users", { action: "reactivate", userId: fixture.cliente_id });
  const untagged = await waitFor(() => [...contacts.values()][0]?.tagged === false &&
    db((database) => database.prepare("SELECT status FROM zoho_crm_contact_sync WHERE user_id = ?").get(fixture.cliente_id)?.status === "sincronizado"));
  ok("La reactivación quita la etiqueta de baja", reactivated.status === 200 && untagged && contacts.size === 1);
  const accountPayload = await admin.get("/api/admin/users");
  ok("Cuentas muestra el estado CRM sin exponer correos completos, folios ni tokens",
    accountPayload.status === 200 &&
    accountPayload.json?.users?.find((user) => user.id === fixture.cliente_id)?.crm_sync_status === "sincronizado" &&
    !accountPayload.text.includes("cliente.demo@example.invalid") && !accountPayload.text.includes("IDC-DEMO-0001") &&
    !accountPayload.text.includes("SIMULATOR_ACCESS"));
  const captureDir = path.resolve(process.env.CAPTURAS_DIR?.trim() || path.join(root, "docs", "reporte", "capturas"));
  fs.mkdirSync(captureDir, { recursive: true });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  await context.addCookies(Object.entries(admin.cookies).map(([name, value]) => ({ name, value, url: base })));
  const page = await context.newPage();
  await page.goto(`${base}/admin/integraciones`, { waitUntil: "networkidle" });
  const crmSection = page.locator("#a12-zoho-crm-sync");
  await crmSection.evaluate((element) => window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 240));
  await page.screenshot({ path: path.join(captureDir, "38-a12-integraciones-crm.png") });
  await page.goto(`${base}/admin/usuarios`, { waitUntil: "networkidle" });
  await page.getByText("Zoho CRM:", { exact: true }).first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(captureDir, "39-a12-cuentas-crm.png") });
  await browser.close();
  browser = undefined;
  const callsBeforeConsolidation = calls.length;
  db((database) => {
    const insert = database.prepare(`INSERT INTO outbox
      (id, event_type, entity_type, entity_id, payload_json, status, attempts, created_at)
      VALUES (?, ?, 'usuario', ?, '{}', 'pendiente', 0, ?)`);
    insert.run("a12-old-alta", "contacto_crm_alta", fixture.cliente_id, new Date(Date.now() - 2000).toISOString());
    insert.run("a12-old-baja", "contacto_crm_baja", fixture.cliente_id, new Date(Date.now() - 1000).toISOString());
  });
  const consolidated = await admin.post("/api/admin/users", { action: "sync_crm", userId: fixture.cliente_id });
  const consolidatedRows = await waitFor(() => {
    const rows = db((database) => database.prepare("SELECT status, zoho_id FROM outbox WHERE id IN ('a12-old-alta', 'a12-old-baja')").all());
    return rows.length === 2 && rows.every((row) => row.status === "enviado" && row.zoho_id && JSON.parse(row.zoho_id).consolidadoEn) && rows;
  });
  ok("La cola consolida intenciones antiguas sin enviar una baja obsoleta",
    consolidated.status === 200 && consolidatedRows &&
    !calls.slice(callsBeforeConsolidation).some((call) => call.path.endsWith("/add_tags")));
  rateLimited = true;
  const retry = await admin.post("/api/admin/users", { action: "sync_crm", userId: fixture.cliente_id });
  const error = await waitFor(() => db((database) => database.prepare("SELECT last_error FROM zoho_crm_contact_sync WHERE user_id = ? AND status = 'error'").get(fixture.cliente_id)));
  ok("El límite de CRM se traduce sin filtrar correo ni token", retry.status === 200 &&
    error?.last_error === "Zoho limitó las peticiones; reintenta más tarde." &&
    !JSON.stringify(error).includes("SIMULATOR_ACCESS"));
  rateLimited = false;
  const secondEmail = "otro-cliente@example.invalid";
  const registration = await new Session().post("/api/auth/register", {
    email: secondEmail, displayName: "Cliente ficticio", password: "ConectaLocal-2026!",
    privacyAccepted: true, privacyVersion: "0.2-borrador",
  });
  const secondRequest = db((database) => database.prepare("SELECT id, user_id FROM account_requests WHERE email = ?").get(secondEmail));
  const approval = secondRequest && await manager.post("/api/coordinator/requests", { requestId: secondRequest.id, action: "approve" });
  const secondSynced = secondRequest && await waitFor(() => db((database) => database.prepare(
    "SELECT status FROM zoho_crm_contact_sync WHERE user_id = ?",
  ).get(secondRequest.user_id)?.status === "sincronizado"));
  ok("Un error no impide enviar otra fila y la aprobación respeta el consentimiento",
    registration.status === 201 && approval?.status === 200 && secondSynced &&
    db((database) => database.prepare("SELECT status FROM zoho_crm_contact_sync WHERE user_id = ?").get(fixture.cliente_id)?.status === "error"));
  const crmDataCalls = calls.filter((call) => call.path.startsWith("/crm/v7/Contacts/") && !call.path.includes("/actions/"));
  ok("Todos los cuerpos de contactos respetan la lista blanca",
    crmDataCalls.every((call) => {
      const payload = JSON.parse(call.body);
      return Object.keys(payload).every((key) => ["data", "duplicate_check_fields"].includes(key)) &&
        Array.isArray(payload.data) && payload.data.length === 1 &&
        Object.keys(payload.data[0]).every((key) => allowed.has(key)) &&
        !/rfc|ine|data_json|raz[oó]n.social/i.test(call.body);
    }));
  if (fs.existsSync(egressLog)) console.error("Orígenes bloqueados:", fs.readFileSync(egressLog, "utf8").trim());
  ok("Ninguna petición sale del simulador", !fs.existsSync(egressLog));
  server.kill();
  await new Promise((resolve) => server.once("exit", resolve));
  server = undefined;
  const demoEnv = { ...env, APP_MODE: "demo", NEXT_PUBLIC_MODO: "demo" };
  for (const args of [[tsx, "scripts/write-build-mode.ts"], [path.join(root, "node_modules", "next", "dist", "bin", "next"), "build"]]) {
    const result = spawnSync(process.execPath, args, { cwd: root, env: demoEnv, encoding: "utf8", timeout: 180_000 });
    if (result.status !== 0) throw new Error(`No se pudo compilar el modo demo: ${(result.stderr || result.stdout || "").slice(-1600)}`);
  }
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)],
    { cwd: root, env: demoEnv, stdio: "ignore" });
  const demoReady = await waitFor(() => server.exitCode === null && fetch(`${base}/api/health`).then((response) => response.ok).catch(() => false));
  if (!demoReady) throw new Error("No inició el servidor demo aislado.");
  const demoResponse = await fetch(`${base}/api/admin/integraciones`, {
    method: "POST", headers: { origin: base, "content-type": "application/json" },
    body: JSON.stringify({ action: "zoho_crm_sync", enabled: true }),
  });
  ok("En demo el interruptor CRM no está disponible por API", demoResponse.status === 404);
} catch (error) {
  fail += 1;
  console.error("  ❌ Error en A12:", error instanceof Error ? error.message : "fallo desconocido");
} finally {
  if (browser) await browser.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
  }
  if (simulator) await new Promise((resolve) => simulator.close(resolve));
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${pass} ✅ / ${fail} ❌`);
if (fail) process.exitCode = 1;
