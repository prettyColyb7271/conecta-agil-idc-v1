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
const port = 3214;
const base = `http://localhost:${port}`;
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-a11-usuarios-"));
const dataDir = path.join(tempRoot, "data");
const databasePath = path.join(dataDir, "conecta-agil.sqlite");
const guardPath = path.join(tempRoot, "deny-external.cjs");
const egressLog = path.join(tempRoot, "blocked-egress.txt");
const captureDir = path.resolve(process.env.CAPTURAS_DIR?.trim() || path.join(root, "docs", "reporte", "capturas"));
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const password = "ConectaLocal-2026!";
const adminEmail = "seguridad.demo@example.invalid";
const scopes = [
  "ZohoProjects.portals.READ",
  "ZohoProjects.projects.READ",
  "ZohoProjects.tasks.ALL",
  "ZohoProjects.users.READ",
  "ZohoProjects.users.CREATE",
  "ZohoProjects.users.DELETE",
];
let scopeMode = "base";
let planLimitEmails = new Set();
let simulator;
let simulatorBase;
let server;
let browser;
let database;
let pass = 0;
let fail = 0;
const failures = [];
const simulatorCalls = [];
const appResponses = [];
const zohoUsers = new Map();
const taskCalls = [];

const env = {
  ...process.env,
  APP_MODE: "local",
  NEXT_PUBLIC_MODO: "local",
  LOCAL_DATA_DIR: dataDir,
  MFA_ENCRYPTION_KEY: "a1".repeat(32),
  MFA_ENCRYPTION_KEY_ANTERIOR: "",
  MFA_REQUIRED_ROLES: "admin_seguridad",
  NEXT_TELEMETRY_DISABLED: "1",
  EMAIL_TRANSPORT: "file",
  EMAIL_FROM: "Conecta Agil <no-reply@example.invalid>",
  RESEND_API_KEY: "",
  ZOHO_TRANSPORT: "file",
  ZOHO_CLIENT_ID: "",
  ZOHO_CLIENT_SECRET: "",
  ZOHO_REFRESH_TOKEN: "",
  ZOHO_PORTAL_ID: "",
  ZOHO_PROJECT_ID: "",
  ZOHO_DC: "com",
};

function ok(name, condition, detail = "") {
  if (condition) {
    pass += 1;
    console.log("  ✅", name);
  } else {
    fail += 1;
    failures.push(name);
    console.log("  ❌", name, detail);
  }
}

function db(read) {
  const connection = new DatabaseSync(databasePath);
  connection.exec("PRAGMA busy_timeout = 5000;");
  try { return read(connection); } finally { connection.close(); }
}

function dbRun(sql, ...params) {
  db((connection) => connection.prepare(sql).run(...params));
}

function base32Decode(value) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let buffer = 0;
  const bytes = [];
  for (const character of value) {
    buffer = (buffer << 5) | alphabet.indexOf(character);
    bits += 5;
    if (bits >= 8) { bytes.push((buffer >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(bytes);
}

function totp(secret) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = crypto.createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

class Session {
  cookies = {};
  async request(method, route, body) {
    const headers = { origin: base };
    if (Object.keys(this.cookies).length) {
      headers.cookie = Object.entries(this.cookies).map(([key, value]) => `${key}=${value}`).join("; ");
    }
    if (body !== undefined) headers["content-type"] = "application/json";
    const response = await fetch(`${base}${route}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
    });
    for (const value of response.headers.getSetCookie()) {
      const [pair] = value.split(";");
      const index = pair.indexOf("=");
      const key = pair.slice(0, index);
      const content = pair.slice(index + 1);
      if (content) this.cookies[key] = content;
      else delete this.cookies[key];
    }
    const text = await response.text();
    appResponses.push(text);
    let json;
    try { json = JSON.parse(text); } catch {}
    return { status: response.status, text, json };
  }
  get(route) { return this.request("GET", route); }
  post(route, body) { return this.request("POST", route, body); }
}

function parseForm(body) {
  return Object.fromEntries(new URLSearchParams(body));
}

async function startSimulator() {
  simulator = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString("utf8");
    const url = new URL(request.url, "http://127.0.0.1");
    simulatorCalls.push({ method: request.method, path: url.pathname, body });
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/accounts/oauth/v2/token" && request.method === "POST") {
      const form = parseForm(body);
      if (form.grant_type === "authorization_code") {
        response.end(JSON.stringify({
          refresh_token: "A11_SIMULATOR_REFRESH_TOKEN",
          scope: (scopeMode === "base" ? scopes.slice(0, 3) : scopes).join(","),
        }));
        return;
      }
      if (form.grant_type === "refresh_token") {
        response.end(JSON.stringify({ access_token: "A11_SIMULATOR_ACCESS_TOKEN", expires_in: 3600 }));
        return;
      }
    }
    if (url.pathname === "/restapi/portals/" && request.method === "GET") {
      response.end(JSON.stringify({ portals: [{ id: "1001", name: "Portal IDC ficticio" }] }));
      return;
    }
    if (url.pathname === "/restapi/portal/1001/projects/" && request.method === "GET") {
      response.end(JSON.stringify({ projects: [{ id: "2002", name: "Proyecto IDC ficticio" }] }));
      return;
    }
    if (url.pathname === "/restapi/portal/1001/projects/2002/" && request.method === "GET") {
      response.end(JSON.stringify({ projects: [{ id: "2002", name: "Proyecto IDC ficticio" }] }));
      return;
    }
    if (url.pathname === "/restapi/portal/1001/projects/2002/users/" && request.method === "GET") {
      response.end(JSON.stringify({ users: [...zohoUsers.values()] }));
      return;
    }
    if (url.pathname === "/restapi/portal/1001/projects/2002/users/" && request.method === "POST") {
      const form = parseForm(body);
      if (planLimitEmails.has(form.email)) {
        response.statusCode = 400;
        response.end(JSON.stringify({ error: "Maximum number of users for plan reached" }));
        return;
      }
      const existing = [...zohoUsers.values()].find((user) => user.email === form.email);
      if (existing) {
        response.end(JSON.stringify({ users: [existing] }));
        return;
      }
      const user = { id: String(5000 + zohoUsers.size), email: form.email, active: true };
      zohoUsers.set(user.id, user);
      response.end(JSON.stringify({ users: [user] }));
      return;
    }
    const removeUser = url.pathname.match(/^\/restapi\/portal\/1001\/project\/2002\/users\/(\d+)\/$/);
    if (removeUser && request.method === "DELETE") {
      zohoUsers.delete(removeUser[1]);
      response.end(JSON.stringify({ users: [{ id: removeUser[1] }] }));
      return;
    }
    const updateTask = url.pathname.match(/^\/restapi\/portal\/1001\/projects\/2002\/tasks\/(\d+)\/$/);
    const createTask = url.pathname === "/restapi/portal/1001/projects/2002/tasks/";
    if ((createTask || updateTask) && request.method === "POST") {
      const task = { id: updateTask?.[1] ?? String(9000 + taskCalls.length), ...parseForm(body) };
      taskCalls.push({ ...task, created: createTask });
      response.end(JSON.stringify({ tasks: [{ id: task.id }] }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "simulator-route-not-found" }));
  });
  await new Promise((resolve) => simulator.listen(0, "127.0.0.1", resolve));
  simulatorBase = `http://127.0.0.1:${simulator.address().port}`;
}

fs.writeFileSync(guardPath, `
const fs = require("node:fs");
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw);
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    fs.appendFileSync(process.env.A11_EGRESS_LOG, url.hostname + "\\n");
    throw new Error("A11 test blocked external egress.");
  }
  return originalFetch(input, init);
};
`);
Object.assign(env, {
  A11_EGRESS_LOG: egressLog,
  ZOHO_ACCOUNTS_URL: "http://127.0.0.1:1/accounts",
  ZOHO_PROJECTS_API_URL: "http://127.0.0.1:1",
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require "${guardPath.replaceAll("\\", "/")}"`.trim(),
});

function runTsx(script) {
  return spawnSync(process.execPath, [tsx, script], { cwd: root, env, encoding: "utf8", timeout: 60_000 });
}

async function startServer(mode = "local") {
  const serverPort = mode === "demo" ? 3215 : port;
  const serverBase = `http://localhost:${serverPort}`;
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(serverPort)], {
    cwd: root,
    env: { ...env, APP_MODE: mode, NEXT_PUBLIC_MODO: mode, ZOHO_ACCOUNTS_URL: `${simulatorBase}/accounts`, ZOHO_PROJECTS_API_URL: simulatorBase },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let serverOutput = "";
  server.stdout.setEncoding("utf8").on("data", (chunk) => { serverOutput += chunk; });
  server.stderr.setEncoding("utf8").on("data", (chunk) => { serverOutput += chunk; });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && server.exitCode === null && server.signalCode === null) {
    try { if ((await fetch(`${serverBase}/api/health`)).ok) return true; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (serverOutput) console.error(`Servidor ${mode} (${server.exitCode ?? server.signalCode}): ${serverOutput.slice(-1200)}`);
  return false;
}

function buildMode(mode) {
  const buildEnv = { ...env, APP_MODE: mode, NEXT_PUBLIC_MODO: mode };
  const modeResult = spawnSync(process.execPath, [tsx, "scripts/write-build-mode.ts"], {
    cwd: root,
    env: buildEnv,
    encoding: "utf8",
    timeout: 30_000,
  });
  if (modeResult.status !== 0) {
    throw new Error(`No se pudo preparar el modo ${mode}: ${(modeResult.stderr || modeResult.stdout || "").slice(-1600)}`);
  }
  const result = spawnSync(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "build"], {
    cwd: root,
    env: buildEnv,
    encoding: "utf8",
    timeout: 180_000,
  });
  if (result.status !== 0) {
    throw new Error(`No se pudo compilar el modo ${mode}: ${(result.stderr || result.stdout || "").slice(-1600)}`);
  }
}

async function stopServer() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  server.kill();
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 3_000);
    server.once("exit", () => { clearTimeout(timer); resolve(); });
  });
  server = null;
}

async function login(email) {
  const session = new Session();
  const response = await session.post("/api/auth/login", { email, password });
  return { session, response };
}

async function integrationPost(admin, action, values = {}) {
  return admin.post("/api/admin/integraciones", { action, ...values });
}

async function waitFor(check, timeout = 8_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

async function inViewport(locator) {
  const box = await locator.boundingBox();
  return Boolean(box && box.y >= 0 && box.y + box.height <= 768);
}

function createTaskSnapshot(managerName, responsibleZohoUserId, createdAt = new Date().toISOString()) {
  const tasks = Array.from({ length: 8 }, (_, index) => {
    const task = {
      gate: index + 1,
      label: `Gate ${index + 1}`,
      status: "Pendiente",
      openedAt: null,
      closedAt: null,
      responsible: managerName,
      subtasks: [],
    };
    if (responsibleZohoUserId !== undefined) task.responsibleZohoUserId = responsibleZohoUserId;
    return task;
  });
  return { createdAt, payload: JSON.stringify({ version: 1, eventType: "reasignacion_responsable", folio: "IDC-DEMO-0001", createdAt, responsible: managerName, tasks }) };
}

function insertExpedienteOutbox(id, expedienteId, managerName, responsibleZohoUserId, createdAt) {
  const snapshot = createTaskSnapshot(managerName, responsibleZohoUserId, createdAt);
  dbRun(`INSERT INTO outbox
    (id, event_type, entity_type, entity_id, expediente_id, payload_json, status, attempts, created_at)
    VALUES (?, 'reasignacion_responsable', 'expediente', ?, ?, ?, 'pendiente', 0, ?)`,
  id, expedienteId, expedienteId, snapshot.payload, snapshot.createdAt);
}

async function createManager(admin, name, email) {
  return admin.post("/api/admin/users", { action: "create_gestor", displayName: name, email });
}

function fixtureUserId(email) {
  return db((connection) => connection.prepare("SELECT id FROM users WHERE email = ?").get(email)?.id);
}

function safeFormBody(task) {
  return task.name === "IDC-DEMO-0001 - Gate 1" &&
    task.description === "Folio: IDC-DEMO-0001\nEstado: Pendiente\nResponsable: A11 Gestor Uno" &&
    task.percent_complete === "0";
}

try {
  fs.mkdirSync(dataDir, { recursive: true });
  const buildModeFile = path.join(root, ".build-mode");
  if (!fs.existsSync(buildModeFile) || fs.readFileSync(buildModeFile, "utf8").trim() !== "local") {
    buildMode("local");
  }
  fs.rmSync(egressLog, { force: true });
  await startSimulator();
  Object.assign(env, {
    ZOHO_ACCOUNTS_URL: `${simulatorBase}/accounts`,
    ZOHO_PROJECTS_API_URL: simulatorBase,
  });
  const migrated = runTsx("scripts/db-migrate.ts");
  const seeded = runTsx("scripts/db-seed.ts");
  if (migrated.status !== 0 || seeded.status !== 0) throw new Error("No se pudo preparar la base ficticia aislada de A11.");
  if (!await startServer()) throw new Error("No respondió el servidor ficticio aislado de A11.");

  const adminLogin = await login(adminEmail);
  if (adminLogin.response.status !== 200) throw new Error("No inició sesión el admin ficticio.");
  const admin = adminLogin.session;
  const mfaBegin = await admin.post("/api/auth/mfa", { action: "begin" });
  const secret = mfaBegin.json?.secret;
  if (mfaBegin.status !== 200 || typeof secret !== "string") throw new Error("No se pudo inicializar OneAuth en la base ficticia.");
  await new Promise((resolve) => setTimeout(resolve, 30_100));
  const mfaConfirm = await admin.post("/api/auth/mfa", { action: "confirm", code: totp(secret) });
  if (mfaConfirm.status !== 200) throw new Error("No se pudo habilitar OneAuth en la base ficticia.");

  const seededManager = await login("coordinador.demo@example.invalid");
  const seededClient = await login("cliente.demo@example.invalid");
  ok("Gestor IDC y Cliente reciben 403 en Integraciones", seededManager.response.status === 200 &&
    seededClient.response.status === 200 &&
    (await seededManager.session.get("/api/admin/integraciones")).status === 403 &&
    (await seededClient.session.get("/api/admin/integraciones")).status === 403);

  scopeMode = "base";
  const connectMissing = await integrationPost(admin, "zoho_connect", {
    clientId: "A11_SIMULATOR_CLIENT",
    clientSecret: "A11_SIMULATOR_SECRET",
    code: "A11_SIMULATOR_AUTH_CODE",
    dataCenter: "com",
  });
  const testMissing = await integrationPost(admin, "zoho_test", { portalId: "1001", projectId: "2002" });
  const apiMissing = await integrationPost(admin, "zoho_transport", { transport: "api", confirmed: true });
  const syncMissing = await integrationPost(admin, "zoho_manager_sync", { enabled: true });
  ok("Scopes de usuario ausentes bloquean la sincronización con mensaje explícito",
    connectMissing.status === 200 && testMissing.status === 200 && apiMissing.status === 200 &&
    syncMissing.status === 400 && syncMissing.json?.error === "Faltan permisos: reconecta Zoho");

  const managerOneEmail = "a11.gestor.uno@example.invalid";
  const managerOne = await createManager(admin, "A11 Gestor Uno", managerOneEmail);
  const managerOneId = fixtureUserId(managerOneEmail);
  const expedienteId = db((connection) => connection.prepare("SELECT id FROM expedientes WHERE folio = 'IDC-DEMO-0001'").get()?.id);
  const adminId = fixtureUserId(adminEmail);
  if (managerOne.status !== 201 || !managerOneId || !expedienteId || !adminId) throw new Error("No se pudo preparar el Gestor y expediente ficticios.");
  const initialTime = new Date().toISOString();
  dbRun("UPDATE expediente_assignments SET ends_at = ? WHERE expediente_id = ? AND assignment_type = 'coordinador_idc' AND ends_at IS NULL", initialTime, expedienteId);
  dbRun(`INSERT INTO expediente_assignments
    (id, expediente_id, user_id, assignment_type, assigned_by, starts_at, created_at)
    VALUES (?, ?, ?, 'coordinador_idc', ?, ?, ?)`,
  crypto.randomUUID(), expedienteId, managerOneId, adminId, initialTime, initialTime);
  dbRun("UPDATE expedientes SET gestor_id = ?, updated_at = ? WHERE id = ?", managerOneId, initialTime, expedienteId);

  insertExpedienteOutbox("a11-task-baseline", expedienteId, "A11 Gestor Uno", undefined,
    new Date(Date.now() - 180_000).toISOString());
  const baseline = await admin.post("/api/admin/integraciones", { id: "a11-task-baseline" });
  await waitFor(() => db((connection) => connection.prepare("SELECT status FROM outbox WHERE id = ?").get("a11-task-baseline")?.status === "enviado"));
  const baselineTasks = taskCalls.slice(0, 8);
  ok("Con sincronización apagada, las ocho tareas conservan el cuerpo anterior y no envían responsable",
    baseline.status === 200 && baselineTasks.length === 8 && baselineTasks.every((task) => task.created &&
      !Object.hasOwn(task, "person_responsible")) && safeFormBody(baselineTasks[0]));
  ok("Alta de Gestor con la sincronización apagada no crea outbox ni llama a usuarios",
    db((connection) => connection.prepare("SELECT COUNT(*) AS count FROM outbox WHERE entity_type = 'usuario'").get().count) === 0 &&
    !simulatorCalls.some((call) => call.path.endsWith("/users/")));

  scopeMode = "full";
  const connectFull = await integrationPost(admin, "zoho_connect", {
    clientId: "A11_SIMULATOR_CLIENT",
    clientSecret: "A11_SIMULATOR_SECRET",
    code: "A11_SIMULATOR_AUTH_CODE",
    dataCenter: "com",
  });
  const testFull = await integrationPost(admin, "zoho_test", { portalId: "1001", projectId: "2002" });
  const apiFull = await integrationPost(admin, "zoho_transport", { transport: "api", confirmed: true });
  dbRun("UPDATE sessions SET mfa_recent_verified_at = NULL WHERE user_id = ?", adminId);
  const mfaBlocked = await integrationPost(admin, "zoho_manager_sync", { enabled: true });
  const sessionToken = admin.cookies["conecta-session"];
  const sessionId = db((connection) => connection.prepare("SELECT id FROM sessions WHERE session_token_hash = ?")
    .get(crypto.createHash("sha256").update(sessionToken).digest("hex"))?.id);
  const nextStep = Math.floor(Date.now() / 30_000) + 1;
  while (Math.floor(Date.now() / 30_000) < nextStep) await new Promise((resolve) => setTimeout(resolve, 100));
  const mfaCode = totp(secret);
  const mfaAllowed = await integrationPost(admin, "zoho_manager_sync", { enabled: true, oneAuthCode: mfaCode });
  ok("Activar la sincronización requiere MFA reciente y los scopes completos",
    connectFull.status === 200 && testFull.status === 200 && apiFull.status === 200 &&
    mfaBlocked.status === 428 && mfaAllowed.status === 200 && sessionId);

  const accountResponse = await admin.get("/api/admin/users");
  const usersPayload = JSON.stringify(accountResponse.json ?? {});
  const secretFreeResponse = !usersPayload.includes("A11_SIMULATOR_ACCESS_TOKEN") &&
    !usersPayload.includes("A11_SIMULATOR_REFRESH_TOKEN") && !usersPayload.includes(managerOneEmail);
  ok("La pantalla de cuentas entrega el estado Zoho sin correo completo ni tokens",
    accountResponse.status === 200 && accountResponse.json?.zohoSyncEnabled === true && secretFreeResponse);

  const syncOne = await admin.post("/api/admin/users", { action: "sync_zoho", userId: managerOneId });
  const managerOneSync = await waitFor(() => db((connection) => connection.prepare(
    "SELECT zoho_user_id, status FROM zoho_user_sync WHERE user_id = ?",
  ).get(managerOneId)?.status === "sincronizado" ? connection.prepare(
    "SELECT zoho_user_id, status FROM zoho_user_sync WHERE user_id = ?",
  ).get(managerOneId) : null));
  await waitFor(() => taskCalls.some((task) => task.person_responsible === managerOneSync?.zoho_user_id));
  ok("Alta por outbox guarda el id de Zoho y actualiza las tareas asignadas",
    syncOne.status === 200 && Boolean(managerOneSync?.zoho_user_id) &&
    zohoUsers.has(managerOneSync.zoho_user_id) &&
    taskCalls.some((task) => task.person_responsible === managerOneSync.zoho_user_id));

  const managerTwoEmail = "a11.gestor.dos@example.invalid";
  planLimitEmails = new Set([managerTwoEmail]);
  const managerTwo = await createManager(admin, "A11 Gestor Dos", managerTwoEmail);
  const managerTwoId = fixtureUserId(managerTwoEmail);
  const managerTwoError = managerTwoId && await waitFor(() => db((connection) => connection.prepare(
    "SELECT status, last_error FROM zoho_user_sync WHERE user_id = ?",
  ).get(managerTwoId)?.status === "error" ? connection.prepare(
    "SELECT status, last_error FROM zoho_user_sync WHERE user_id = ?",
  ).get(managerTwoId) : null));
  ok("El límite del plan se traduce sin filtrar correo y la cola registra el error",
    managerTwo.status === 201 && managerTwoError?.last_error === "Límite de usuarios del plan alcanzado" &&
    !String(managerTwoError?.last_error).includes(managerTwoEmail));

  const reassignmentAt = new Date().toISOString();
  dbRun("UPDATE expediente_assignments SET ends_at = ? WHERE expediente_id = ? AND assignment_type = 'coordinador_idc' AND ends_at IS NULL", reassignmentAt, expedienteId);
  dbRun(`INSERT INTO expediente_assignments
    (id, expediente_id, user_id, assignment_type, assigned_by, starts_at, created_at)
    VALUES (?, ?, ?, 'coordinador_idc', ?, ?, ?)`,
  crypto.randomUUID(), expedienteId, managerTwoId, adminId, reassignmentAt, reassignmentAt);
  dbRun("UPDATE expedientes SET gestor_id = ?, updated_at = ? WHERE id = ?", managerTwoId, reassignmentAt, expedienteId);
  insertExpedienteOutbox("a11-task-unsynced", expedienteId, "A11 Gestor Dos", null);
  dbRun("UPDATE outbox SET status = 'enviando', last_attempt_at = ? WHERE id = ?",
    new Date(Date.now() - 180_000).toISOString(), "a11-task-unsynced");
  const callsBeforeUnsynced = taskCalls.length;
  const unsyncedResponse = await admin.post("/api/admin/integraciones", { id: "a11-task-unsynced" });
  const unsyncedRow = await waitFor(() => db((connection) => connection.prepare(
    "SELECT status, zoho_id FROM outbox WHERE id = ?",
  ).get("a11-task-unsynced")?.status === "enviado"
    ? connection.prepare("SELECT status, zoho_id FROM outbox WHERE id = ?").get("a11-task-unsynced")
    : null));
  const unsyncedTaskCalls = taskCalls.slice(callsBeforeUnsynced);
  ok("Un Gestor sin id Zoho no bloquea la tarea y no deja responsable anterior",
    unsyncedResponse.status === 200 && unsyncedRow?.status === "enviado" && unsyncedRow.zoho_id &&
    unsyncedTaskCalls.length === 8 && unsyncedTaskCalls.every((task) => task.person_responsible === "0"),
    JSON.stringify({
      response: unsyncedResponse.json,
      row: unsyncedRow,
      calls: unsyncedTaskCalls.map((task) => ({ id: task.id, responsible: task.person_responsible, name: task.name })),
    }));

  planLimitEmails = new Set();
  const retryTwo = await admin.post("/api/admin/users", { action: "sync_zoho", userId: managerTwoId });
  const managerTwoSync = await waitFor(() => db((connection) => connection.prepare(
    "SELECT zoho_user_id, status FROM zoho_user_sync WHERE user_id = ?",
  ).get(managerTwoId)?.status === "sincronizado" ? connection.prepare(
    "SELECT zoho_user_id, status FROM zoho_user_sync WHERE user_id = ?",
  ).get(managerTwoId) : null));
  await waitFor(() => taskCalls.some((task) => task.person_responsible === managerTwoSync?.zoho_user_id));
  ok("Al sincronizar después, los expedientes activos se reencolan con el responsable correcto",
    retryTwo.status === 200 && managerTwoSync?.status === "sincronizado" &&
    taskCalls.some((task) => task.person_responsible === managerTwoSync.zoho_user_id));

  fs.mkdirSync(captureDir, { recursive: true });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  await context.addCookies(Object.entries(admin.cookies).map(([name, value]) => ({ name, value, url: base })));
  const page = await context.newPage();
  await page.goto(`${base}/admin/integraciones`, { waitUntil: "networkidle" });
  const integrationText = await page.locator("body").innerText();
  await page.locator("#a11-zoho-manager-sync").evaluate((element) => {
    window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY - 450);
  });
  const managerSyncVisible = await inViewport(page.locator("#a11-zoho-manager-sync"));
  const permissionsVisible = await inViewport(page.getByText("ZohoProjects.users.CREATE", { exact: true }));
  const integrationCapture = path.join(captureDir, "a11-integraciones-gestores.png");
  await page.screenshot({ path: integrationCapture });
  await page.goto(`${base}/admin/usuarios`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const accountsText = await page.locator("body").innerText();
  const managerCard = page.locator("li").filter({ hasText: "A11 Gestor Uno" }).first();
  await managerCard.scrollIntoViewIfNeeded();
  const managerStatusVisible = await inViewport(managerCard.getByText("Zoho Projects:", { exact: true })) &&
    await inViewport(managerCard.getByText("Sincronizado", { exact: true })) &&
    await inViewport(managerCard.getByText("Sincronizar ahora", { exact: true }));
  const accountsCapture = path.join(captureDir, "a11-cuentas-zoho.png");
  await page.screenshot({ path: accountsCapture });
  ok("Capturas 34–35 muestran el control de permisos y estado por Gestor (1366×768)",
    integrationText.includes("Sincronizar Gestores IDC con Zoho Projects") &&
    accountsText.includes("Zoho Projects") &&
    managerSyncVisible && permissionsVisible && managerStatusVisible &&
    fs.existsSync(integrationCapture) && fs.existsSync(accountsCapture) &&
    [integrationCapture, accountsCapture].every((file) => {
      const image = fs.readFileSync(file);
      return image.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
        image.readUInt32BE(16) === 1366 && image.readUInt32BE(20) === 768;
    }));
  await context.close();
  await browser.close();
  browser = null;

  const reassignToOne = await admin.post("/api/admin/users", {
    action: "deactivate",
    userId: managerTwoId,
    reason: "Prueba ficticia A11",
    reassignToId: managerOneId,
  });
  const managerTwoZohoRemoval = await waitFor(() => {
    const row = db((connection) => connection.prepare("SELECT status FROM zoho_user_sync WHERE user_id = ?").get(managerTwoId));
    return row?.status === "no_aplica" ? row : null;
  });
  const removedOne = [...zohoUsers.values()].every((user) => user.email !== managerTwoEmail);
  ok("Baja por outbox quita al Gestor del proyecto y conserva el flujo de reasignación",
    reassignToOne.status === 200 && managerTwoZohoRemoval && removedOne);

  const reactivated = await admin.post("/api/admin/users", { action: "reactivate", userId: managerTwoId });
  const reactivatedSync = await waitFor(() => db((connection) => connection.prepare(
    "SELECT zoho_user_id, status FROM zoho_user_sync WHERE user_id = ?",
  ).get(managerTwoId)?.status === "sincronizado" ? connection.prepare(
    "SELECT zoho_user_id, status FROM zoho_user_sync WHERE user_id = ?",
  ).get(managerTwoId) : null));
  ok("Reactivar un Gestor genera una nueva alta de usuario en Zoho",
    reactivated.status === 200 && reactivatedSync?.status === "sincronizado" &&
    [...zohoUsers.values()].some((user) => user.email === managerTwoEmail));

  const managerThreeEmail = "a11.consolidacion@example.invalid";
  await integrationPost(admin, "zoho_manager_sync", { enabled: false });
  const managerThree = await createManager(admin, "A11 Consolidación", managerThreeEmail);
  const managerThreeId = fixtureUserId(managerThreeEmail);
  const oldIntentId = "a11-consolidated-old";
  const latestIntentId = "a11-consolidated-latest";
  const createdOld = new Date(Date.now() - 240_000).toISOString();
  const createdLatest = new Date(Date.now() - 180_000).toISOString();
  dbRun("UPDATE users SET status = 'baja' WHERE id = ?", managerThreeId);
  dbRun(`INSERT INTO zoho_user_sync (user_id, status, updated_at)
    VALUES (?, 'pendiente', ?) ON CONFLICT(user_id) DO UPDATE SET status = 'pendiente', updated_at = excluded.updated_at`,
  managerThreeId, createdLatest);
  for (const [id, eventType, createdAt] of [
    [oldIntentId, "usuario_zoho_alta", createdOld],
    [latestIntentId, "usuario_zoho_baja", createdLatest],
  ]) {
    dbRun(`INSERT INTO outbox
      (id, event_type, entity_type, entity_id, expediente_id, payload_json, status, attempts, created_at)
      VALUES (?, ?, 'usuario', ?, NULL, ?, 'pendiente', 0, ?)`,
    id, eventType, managerThreeId, JSON.stringify({ version: 1, userId: managerThreeId }), createdAt);
  }
  await integrationPost(admin, "zoho_manager_sync", { enabled: true });
  const consolidateResponse = await admin.post("/api/admin/integraciones", { id: oldIntentId });
  const consolidatedRows = db((connection) => connection.prepare(
    "SELECT id, status, zoho_id FROM outbox WHERE id IN (?, ?) ORDER BY created_at",
  ).all(oldIntentId, latestIntentId));
  ok("La última intención pendiente prevalece y las anteriores quedan consolidadas",
    managerThree.status === 201 && consolidateResponse.status === 200 &&
    consolidatedRows.length === 2 && consolidatedRows.every((row) => row.status === "enviado") &&
    JSON.parse(consolidatedRows[0].zoho_id).consolidadoEn === latestIntentId &&
    ![...zohoUsers.values()].some((user) => user.email === managerThreeEmail));

  const auditRows = db((connection) => connection.prepare(
    "SELECT metadata_json FROM audit_events WHERE event_type IN ('alta_gestor_idc', 'sincronizacion_gestor_zoho_solicitada')",
  ).all());
  const userOutbox = db((connection) => connection.prepare(
    "SELECT payload_json, last_error FROM outbox WHERE entity_type = 'usuario'",
  ).all());
  const privacyClean = [...auditRows, ...userOutbox].every((row) =>
    !JSON.stringify(row).includes(managerOneEmail) &&
    !JSON.stringify(row).includes(managerTwoEmail) &&
    !JSON.stringify(row).includes("A11_SIMULATOR_ACCESS_TOKEN") &&
    !JSON.stringify(row).includes("A11_SIMULATOR_REFRESH_TOKEN"));
  ok("Bitácora, payloads, errores y respuestas no guardan correo completo ni tokens", privacyClean &&
    appResponses.every((text) => !text.includes("A11_SIMULATOR_ACCESS_TOKEN") && !text.includes("A11_SIMULATOR_REFRESH_TOKEN")));
  const blockedHosts = fs.existsSync(egressLog) ? fs.readFileSync(egressLog, "utf8").trim().split(/\r?\n/) : [];
  ok("Todo el tráfico externo queda bloqueado; Zoho usa solo el simulador", simulatorCalls.length > 0 &&
    !simulatorCalls.some((call) => !call.path.startsWith("/accounts/") && !call.path.startsWith("/restapi/")) &&
    blockedHosts.length === 0, JSON.stringify({
      nonSimulatorCalls: simulatorCalls.filter((call) => !call.path.startsWith("/accounts/") && !call.path.startsWith("/restapi/")),
      blockedHosts,
    }));

  await stopServer();
  buildMode("demo");
  if (!await startServer("demo")) throw new Error("No respondió el servidor ficticio en modo demo.");
  ok("En modo demo, la API local de Integraciones responde 404",
    (await fetch("http://localhost:3215/api/admin/integraciones")).status === 404);
} catch (error) {
  fail += 1;
  failures.push("Ejecución completa de A11");
  console.error("  ❌ Ejecución completa de A11:", error instanceof Error ? error.message : "error desconocido");
} finally {
  if (browser) await browser.close().catch(() => {});
  if (database) database.close();
  await stopServer();
  if (simulator) await new Promise((resolve) => simulator.close(resolve));
  try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {}
  console.log(`\nRESULTADO A11: ${pass} ✅ / ${fail} ❌`);
  if (fail) process.exitCode = 1;
}
