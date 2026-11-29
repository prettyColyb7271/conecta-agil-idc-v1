import crypto from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";

const root = path.resolve(process.argv[2] ?? process.cwd());
const port = 3213;
const base = `http://localhost:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-a10-integraciones-"));
const backupDir = path.join(os.tmpdir(), `conecta-a10-respaldos-${crypto.randomUUID()}`);
const restoreDir = path.join(os.tmpdir(), `conecta-a10-restaurar-${crypto.randomUUID()}`);
const rotationConfigDir = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-a10-rotacion-config-"));
const databasePath = path.join(dataDir, "conecta-agil.sqlite");
const oldKey = "a1".repeat(32);
const newKey = "b2".repeat(32);
const password = "ConectaLocal-2026!";
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const sentinel = {
  clientIdEnv: "A10_ENV_ZOHO_CLIENT_ID_SENTINEL",
  clientSecretEnv: "A10_ENV_ZOHO_CLIENT_SECRET_SENTINEL",
  refreshTokenEnv: "A10_ENV_ZOHO_REFRESH_TOKEN_SENTINEL",
  resendEnv: "A10_ENV_RESEND_API_KEY_SENTINEL",
  clientIdPlatform: "A10_PLATFORM_ZOHO_CLIENT_ID_SENTINEL",
  clientSecretPlatform: "A10_PLATFORM_ZOHO_CLIENT_SECRET_SENTINEL",
  refreshTokenPlatform: "A10_PLATFORM_ZOHO_REFRESH_TOKEN_SENTINEL",
  resendPlatform: "A10_PLATFORM_RESEND_API_KEY_SENTINEL",
  authorizationCode: "A10_SELF_CLIENT_CODE_SENTINEL",
  filename: "A10_PRIVATE_FILENAME_SENTINEL.pdf",
  storageKey: "A10_PRIVATE_STORAGE_KEY_SENTINEL.pdf",
  fileContent: "A10_PRIVATE_DOCUMENT_CONTENT_SENTINEL",
};
const scopes = [
  "ZohoProjects.portals.READ",
  "ZohoProjects.projects.READ",
  "ZohoProjects.tasks.ALL",
  "ZohoProjects.users.READ",
  "ZohoProjects.users.CREATE",
  "ZohoProjects.users.DELETE",
];
let oauthScopeMode = "full";
let simulator;
let simulatorBase;
let server;
let browser;
let pass = 0;
let fail = 0;
const failures = [];
const httpCalls = [];
const allResponses = [];
let restorePreviousDir = null;

const ok = (name, condition, detail = "") => {
  if (condition) {
    pass++;
    console.log("  ✅", name);
  } else {
    fail++;
    failures.push(name);
    console.log("  ❌", name, detail);
  }
};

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
    allResponses.push(text);
    let json;
    try { json = JSON.parse(text); } catch {}
    return { status: response.status, text, json };
  }
  get(route) { return this.request("GET", route); }
  post(route, body) { return this.request("POST", route, body); }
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

function totp(secret, step = Math.floor(Date.now() / 30_000)) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = crypto.createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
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
    httpCalls.push({ method: request.method, path: url.pathname, body, authorization: request.headers.authorization ?? "" });
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/accounts/oauth/v2/token" && request.method === "POST") {
      const form = parseForm(body);
      if (form.grant_type === "authorization_code") {
        const tokenResponse = { refresh_token: sentinel.refreshTokenPlatform };
        if (oauthScopeMode !== "omitted") {
          tokenResponse.scope = (oauthScopeMode === "incomplete"
            ? scopes.filter((scope) => scope !== "ZohoProjects.tasks.ALL")
            : scopes).join(",");
        }
        response.end(JSON.stringify(tokenResponse));
        return;
      }
      if (form.grant_type === "refresh_token") {
        response.end(JSON.stringify({ access_token: "A10_LOCAL_SIMULATOR_ACCESS_TOKEN", expires_in: 3600 }));
        return;
      }
    }
    if (url.pathname === "/projects/restapi/portals/" && request.method === "GET") {
      response.end(JSON.stringify({ portals: [{ id: "1001", name: "Portal IDC ficticio" }] }));
      return;
    }
    if (url.pathname === "/projects/restapi/portal/1001/projects/" && request.method === "GET") {
      response.end(JSON.stringify({ projects: [{ id: "2002", name: "Proyecto de prueba" }] }));
      return;
    }
    if (url.pathname === "/projects/restapi/portal/1001/projects/2002/" && request.method === "GET") {
      response.end(JSON.stringify({ projects: [{ id: "2002", name: "Proyecto de prueba" }] }));
      return;
    }
    if (url.pathname === "/resend/emails" && request.method === "POST") {
      response.end(JSON.stringify({ id: "a10-local-email" }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "simulador no reconoce la ruta" }));
  });
  await new Promise((resolve) => simulator.listen(0, "127.0.0.1", resolve));
  simulatorBase = `http://127.0.0.1:${simulator.address().port}`;
}

const guardPath = path.join(dataDir, "deny-external.cjs");
const egressLog = path.join(dataDir, "blocked-egress.txt");
fs.writeFileSync(guardPath, `
const fs = require("node:fs");
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw);
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    fs.appendFileSync(process.env.A10_EGRESS_LOG, url.hostname + "\\\\n");
    throw new Error("A10 test blocked external egress.");
  }
  return originalFetch(input, init);
};
`);

const baseEnv = {
  ...process.env,
  APP_MODE: "local",
  NEXT_PUBLIC_MODO: "local",
  LOCAL_DATA_DIR: dataDir,
  MFA_ENCRYPTION_KEY: oldKey,
  MFA_ENCRYPTION_KEY_ANTERIOR: "",
  MFA_REQUIRED_ROLES: "admin_seguridad",
  EMAIL_TRANSPORT: "file",
  EMAIL_FROM: "Conecta Ágil <env-a10@example.invalid>",
  EMAIL_TEST_TO: "env-test@example.invalid",
  RESEND_API_KEY: sentinel.resendEnv,
  RESEND_API_URL: `${simulatorBase ?? "http://127.0.0.1:1"}/resend/emails`,
  ZOHO_TRANSPORT: "file",
  ZOHO_CLIENT_ID: sentinel.clientIdEnv,
  ZOHO_CLIENT_SECRET: sentinel.clientSecretEnv,
  ZOHO_REFRESH_TOKEN: sentinel.refreshTokenEnv,
  ZOHO_PORTAL_ID: "",
  ZOHO_PROJECT_ID: "",
  ZOHO_DC: "com",
  A10_EGRESS_LOG: egressLog,
  PORT: String(port),
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require "${guardPath.replaceAll("\\", "/")}"`.trim(),
};

async function startApp(key = oldKey) {
  const env = {
    ...baseEnv,
    MFA_ENCRYPTION_KEY: key,
    RESEND_API_URL: `${simulatorBase}/resend/emails`,
    ZOHO_ACCOUNTS_URL: `${simulatorBase}/accounts`,
    ZOHO_PROJECTS_API_URL: `${simulatorBase}/projects`,
  };
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  server.stdout.on("data", (chunk) => { output += chunk.toString(); });
  server.stderr.on("data", (chunk) => { output += chunk.toString(); });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && server.exitCode === null && server.signalCode === null) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`No inició el servidor A10: ${output.slice(-800)}`);
}

async function stopApp() {
  if (!server) return;
  const current = server;
  if (current.exitCode === null && current.signalCode === null) {
    current.kill();
    await new Promise((resolve) => {
      current.once("exit", resolve);
      setTimeout(resolve, 5_000).unref();
    });
  }
  server = undefined;
}

async function login(email) {
  const session = new Session();
  const response = await session.post("/api/auth/login", { email, password });
  return { session, response };
}

async function adminPost(admin, secret, action, values = {}) {
  let response = await admin.post("/api/admin/integraciones", { action, ...values });
  if (response.status === 428) {
    response = await admin.post("/api/admin/integraciones", {
      action,
      ...values,
      oneAuthCode: totp(secret, Math.floor(Date.now() / 30_000) + 1),
    });
  }
  return response;
}

async function storagePost(admin, secret, action, values = {}) {
  let response = await admin.post("/api/admin/almacenamiento", { action, ...values });
  if (response.status === 428) {
    response = await admin.post("/api/admin/almacenamiento", {
      action,
      ...values,
      oneAuthCode: totp(secret, Math.floor(Date.now() / 30_000) + 1),
    });
  }
  return response;
}

function databaseQuery(sql, ...params) {
  const database = new DatabaseSync(databasePath, { readOnly: true });
  database.exec("PRAGMA busy_timeout = 5000;");
  try { return database.prepare(sql).all(...params); }
  finally { database.close(); }
}

function databaseRun(sql, ...params) {
  const database = new DatabaseSync(databasePath);
  database.exec("PRAGMA busy_timeout = 5000;");
  try {
    database.exec("PRAGMA foreign_keys = ON");
    return database.prepare(sql).run(...params);
  } finally { database.close(); }
}

function addFakeDocuments() {
  const rows = databaseQuery("SELECT id, folio, cliente_id FROM expedientes WHERE folio = 'IDC-DEMO-0001'");
  const requirements = databaseQuery("SELECT id, requirement_code FROM expediente_requirements WHERE expediente_id = ? ORDER BY requirement_code LIMIT 3", rows[0].id);
  const user = databaseQuery("SELECT id FROM users WHERE email = 'cliente.demo@example.invalid'")[0];
  const docRoot = path.join(dataDir, "documents");
  fs.mkdirSync(docRoot, { recursive: true });
  const alteredBytes = Buffer.from("original A10 file bytes");
  const missingBytes = Buffer.from("missing A10 file bytes");
  const orphanBytes = Buffer.from("unregistered A10 file bytes");
  const records = [
    { key: "private-a10-altered.pdf", name: sentinel.filename, requirement: requirements[0], content: alteredBytes, createFile: true },
    { key: "private-a10-missing.pdf", name: "A10_PRIVATE_MISSING_FILENAME.pdf", requirement: requirements[1], content: missingBytes, createFile: false },
  ];
  for (const record of records) {
    const documentId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    if (record.createFile) fs.writeFileSync(path.join(docRoot, record.key), record.content);
    databaseRun(`
      INSERT INTO documents (id, expediente_id, requirement_id, document_type, source, sensitivity, status, created_by, created_at, updated_at)
      VALUES (?, ?, ?, 'requisito', 'cliente', 'normal', 'cargado', ?, ?, ?)
    `, documentId, rows[0].id, record.requirement.id, user.id, new Date().toISOString(), new Date().toISOString());
    databaseRun(`
      INSERT INTO document_versions (id, document_id, version_number, storage_key, original_filename, mime_type, size_bytes, sha256, author_id, origin, created_at)
      VALUES (?, ?, 1, ?, ?, 'application/pdf', ?, ?, ?, 'carga', ?)
    `, versionId, documentId, record.key, record.name, record.content.length, crypto.createHash("sha256").update(record.content).digest("hex"), user.id, new Date().toISOString());
  }
  fs.writeFileSync(path.join(docRoot, "unregistered-a10.pdf"), orphanBytes);
  fs.writeFileSync(path.join(docRoot, records[0].key), "altered A10 file bytes");
  return { documentId: databaseQuery("SELECT id FROM documents WHERE requirement_id = ? ORDER BY created_at DESC LIMIT 1", requirements[0].id)[0].id };
}

function prepareConsistentStorageCapture() {
  const docRoot = path.join(dataDir, "documents");
  fs.writeFileSync(path.join(docRoot, "private-a10-altered.pdf"), Buffer.from("original A10 file bytes"));
  fs.writeFileSync(path.join(docRoot, "private-a10-missing.pdf"), Buffer.from("missing A10 file bytes"));
  fs.rmSync(path.join(docRoot, "unregistered-a10.pdf"), { force: true });
  const documentBytes = fs.readdirSync(docRoot, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .reduce((total, entry) => total + fs.statSync(path.join(docRoot, entry.name)).size, 0);
  const folioBytes = Number(databaseQuery(`
    SELECT COALESCE(SUM(v.size_bytes), 0) AS bytes
    FROM document_versions v
    JOIN documents d ON d.id = v.document_id
    JOIN expedientes e ON e.id = d.expediente_id
    WHERE e.folio = 'IDC-DEMO-0001'
  `)[0].bytes);
  return { documentBytes, folioBytes };
}

function hashFile(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function writeRotationConfig(previousKey, currentKey) {
  const contents = [
    `LOCAL_DATA_DIR=${dataDir.replaceAll("\\", "/")}`,
    `MFA_ENCRYPTION_KEY_ANTERIOR=${previousKey}`,
    `MFA_ENCRYPTION_KEY=${currentKey}`,
  ].join("\n");
  fs.writeFileSync(path.join(rotationConfigDir, ".env.local"), contents);
}

try {
  await startSimulator();
  baseEnv.RESEND_API_URL = `${simulatorBase}/resend/emails`;
  execFileSync(process.execPath, [tsx, "scripts/db-migrate.ts"], { cwd: root, env: baseEnv, stdio: "ignore" });
  execFileSync(process.execPath, [tsx, "scripts/db-seed.ts"], { cwd: root, env: baseEnv, stdio: "ignore" });
  const migration = databaseQuery("SELECT filename FROM schema_migrations WHERE filename = '013_integration_settings.sql'");
  ok("migración 013 crea la tabla de configuración de integraciones", migration.length === 1 &&
    databaseQuery("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'integration_settings'").length === 1);

  await startApp(oldKey);
  const adminLogin = await login("seguridad.demo@example.invalid");
  const admin = adminLogin.session;
  ok("admin ficticio inicia sesión para configurar integraciones", adminLogin.response.status === 200);
  const begin = await admin.post("/api/auth/mfa", { action: "begin" });
  const totpSecret = begin.json?.secret;
  const confirmed = await admin.post("/api/auth/mfa", { action: "confirm", code: totp(totpSecret, Math.floor(Date.now() / 30_000)) });
  ok("admin ficticio vincula OneAuth", begin.status === 200 && typeof totpSecret === "string" && confirmed.status === 200);
  const adminId = databaseQuery("SELECT id FROM users WHERE email = 'seguridad.demo@example.invalid'")[0].id;
  databaseRun("UPDATE sessions SET mfa_recent_verified_at = NULL WHERE user_id = ?", adminId);

  const noRecent = await admin.post("/api/admin/integraciones", { action: "zoho_portals" });
  ok("cambios de integración sin MFA reciente piden OneAuth", noRecent.status === 428 && noRecent.json?.mfaRequired === true);

  const initialConfig = await admin.get("/api/admin/integraciones");
  ok("integraciones usan configuración de servidor como alternativa sin devolver secretos",
    initialConfig.status === 200 &&
    initialConfig.json?.configuration?.zoho?.clientId?.source === "server" &&
    initialConfig.json?.configuration?.resend?.apiKey?.source === "server" &&
    !Object.values(sentinel).some((value) => initialConfig.text.includes(value)));
  const serverOnlyPage = await admin.get("/admin/integraciones");
  ok("la tarjeta Zoho explica las credenciales solo del servidor sin mostrar permisos faltantes",
    serverOnlyPage.status === 200 &&
    serverOnlyPage.text.includes("Configurado en el servidor (.env.local). Para administrarlo desde aquí, reconecta Zoho.") &&
    !serverOnlyPage.text.includes("Faltan:"));

  const manager = (await login("coordinador.demo@example.invalid")).session;
  const client = (await login("cliente.demo@example.invalid")).session;
  ok("Gestor y cliente reciben 403 en las rutas locales nuevas",
    (await manager.get("/api/admin/integraciones")).status === 403 &&
    (await manager.post("/api/admin/integraciones", { action: "zoho_portals" })).status === 403 &&
    (await manager.get("/api/admin/almacenamiento")).status === 403 &&
    (await manager.post("/api/admin/almacenamiento", { action: "integrity" })).status === 403 &&
    (await client.get("/api/admin/integraciones")).status === 403 &&
    (await client.post("/api/admin/integraciones", { action: "zoho_portals" })).status === 403 &&
    (await client.get("/api/admin/almacenamiento")).status === 403 &&
    (await client.post("/api/admin/almacenamiento", { action: "integrity" })).status === 403);

  const envZohoOptions = await adminPost(admin, totpSecret, "zoho_portals");
  const envResendTest = await adminPost(admin, totpSecret, "resend_test");
  ok("precedencia inicial usa credenciales de entorno para Zoho y Resend",
    envZohoOptions.status === 200 && envZohoOptions.json?.portals?.[0]?.id === "1001" &&
    envResendTest.status === 200 && httpCalls.some((call) => call.path === "/accounts/oauth/v2/token" && parseForm(call.body).refresh_token === sentinel.refreshTokenEnv) &&
    httpCalls.some((call) => call.path === "/resend/emails" && call.authorization === `Bearer ${sentinel.resendEnv}`),
    `Zoho=${envZohoOptions.status}, Resend=${envResendTest.status}; rutas locales=${httpCalls.map((call) => `${call.method} ${call.path}`).join(" | ")}`);

  const zohoCredentials = {
    clientId: sentinel.clientIdPlatform,
    clientSecret: sentinel.clientSecretPlatform,
    code: sentinel.authorizationCode,
    dataCenter: "com",
  };
  const connect = await adminPost(admin, totpSecret, "zoho_connect", zohoCredentials);
  const portals = await adminPost(admin, totpSecret, "zoho_portals");
  const projects = await adminPost(admin, totpSecret, "zoho_projects", { portalId: "1001" });
  const testConnection = await adminPost(admin, totpSecret, "zoho_test", { portalId: "1001", projectId: "2002" });
  const zohoTransport = await adminPost(admin, totpSecret, "zoho_transport", { transport: "api", confirmed: true });
  ok("Zoho intercambia código, detecta portal/proyecto, prueba conexión y cambia transporte sin reiniciar",
    connect.status === 200 && connect.json?.connected === true && connect.json?.scopesConfirmed === true &&
    portals.json?.portals?.[0]?.name === "Portal IDC ficticio" &&
    projects.json?.projects?.[0]?.id === "2002" &&
    testConnection.status === 200 && testConnection.json?.project === "Proyecto de prueba" &&
    zohoTransport.status === 200 && zohoTransport.json?.transport === "api" &&
    httpCalls.some((call) => call.path === "/accounts/oauth/v2/token" && parseForm(call.body).code === sentinel.authorizationCode) &&
    httpCalls.some((call) => call.path === "/projects/restapi/portal/1001/projects/2002/" && call.method === "GET"),
    `connect=${connect.status}, portals=${portals.status}, projects=${projects.status}, test=${testConnection.status}, transport=${zohoTransport.status}; scopes=${JSON.stringify(connect.json?.scopes ?? [])}; rutas=${httpCalls.map((call) => `${call.method} ${call.path}`).join(" | ")}`);

  await adminPost(admin, totpSecret, "zoho_transport", { transport: "file", confirmed: false });
  oauthScopeMode = "omitted";
  const omittedConnect = await adminPost(admin, totpSecret, "zoho_connect", zohoCredentials);
  const omittedApiBeforeTest = await adminPost(admin, totpSecret, "zoho_transport", { transport: "api", confirmed: true });
  const omittedPortals = await adminPost(admin, totpSecret, "zoho_portals");
  const omittedProjects = await adminPost(admin, totpSecret, "zoho_projects", { portalId: "1001" });
  const omittedTest = await adminPost(admin, totpSecret, "zoho_test", { portalId: "1001", projectId: "2002" });
  const omittedConfiguration = await admin.get("/api/admin/integraciones");
  const omittedApiAfterTest = await adminPost(admin, totpSecret, "zoho_transport", { transport: "api", confirmed: true });
  browser = await chromium.launch({ headless: true });
  const scopeContext = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  await scopeContext.addCookies(Object.entries(admin.cookies).map(([name, value]) => ({ name, value, url: base })));
  const scopePage = await scopeContext.newPage();
  await scopePage.goto(`${base}/admin/integraciones`, { waitUntil: "networkidle" });
  const omittedPageText = await scopePage.locator("body").innerText();
  await scopeContext.close();
  await browser.close();
  browser = undefined;
  ok("OAuth sin scope guarda permisos solicitados y la prueba confirma el acceso API",
    omittedConnect.status === 200 && omittedConnect.json?.scopesConfirmed === false &&
    omittedApiBeforeTest.status === 400 &&
    omittedPortals.status === 200 && omittedProjects.status === 200 && omittedTest.status === 200 &&
    omittedConfiguration.json?.configuration?.zoho?.scopeStatus === "tested" &&
    omittedConfiguration.json?.configuration?.zoho?.canEnableApi === true &&
    omittedPageText.includes("Zoho no informó los permisos; se confirmaron al probar la conexión") &&
    omittedApiAfterTest.status === 200,
    `connect=${omittedConnect.status}, before=${omittedApiBeforeTest.status}, test=${omittedTest.status}, after=${omittedApiAfterTest.status}; status=${omittedConfiguration.json?.configuration?.zoho?.scopeStatus}, enabled=${omittedConfiguration.json?.configuration?.zoho?.canEnableApi}, notice=${omittedPageText.includes("Zoho no informó los permisos; se confirmaron al probar la conexión")}`);

  await adminPost(admin, totpSecret, "zoho_transport", { transport: "file", confirmed: false });
  oauthScopeMode = "incomplete";
  const incompleteConnect = await adminPost(admin, totpSecret, "zoho_connect", zohoCredentials);
  const incompletePortals = await adminPost(admin, totpSecret, "zoho_portals");
  const incompleteProjects = await adminPost(admin, totpSecret, "zoho_projects", { portalId: "1001" });
  const incompleteTest = await adminPost(admin, totpSecret, "zoho_test", { portalId: "1001", projectId: "2002" });
  const incompleteConfiguration = await admin.get("/api/admin/integraciones");
  const incompleteApi = await adminPost(admin, totpSecret, "zoho_transport", { transport: "api", confirmed: true });
  ok("OAuth con permisos explícitos incompletos mantiene bloqueada la API",
    incompleteConnect.status === 200 && incompletePortals.status === 200 &&
    incompleteProjects.status === 200 && incompleteTest.status === 200 &&
    incompleteConfiguration.json?.configuration?.zoho?.scopeStatus === "reported" &&
    incompleteConfiguration.json?.configuration?.zoho?.canEnableApi === false &&
    incompleteApi.status === 400 && incompleteApi.json?.error?.includes("ZohoProjects.tasks.ALL"),
    `connect=${incompleteConnect.status}, test=${incompleteTest.status}, API=${incompleteApi.status}`);

  oauthScopeMode = "full";
  const reconnect = await adminPost(admin, totpSecret, "zoho_connect", zohoCredentials);
  const reconnectPortals = await adminPost(admin, totpSecret, "zoho_portals");
  const reconnectProjects = await adminPost(admin, totpSecret, "zoho_projects", { portalId: "1001" });
  const reconnectTest = await adminPost(admin, totpSecret, "zoho_test", { portalId: "1001", projectId: "2002" });
  const reconnectTransport = await adminPost(admin, totpSecret, "zoho_transport", { transport: "api", confirmed: true });
  ok("reconectar con todos los permisos restablece el modo API",
    reconnect.status === 200 && reconnectPortals.status === 200 && reconnectProjects.status === 200 &&
    reconnectTest.status === 200 && reconnectTransport.status === 200);

  const resendSave = await adminPost(admin, totpSecret, "resend_save", {
    apiKey: sentinel.resendPlatform,
    from: "Conecta Ágil <platform-a10@example.invalid>",
    testTo: "platform-test@example.invalid",
  });
  const resendTest = await adminPost(admin, totpSecret, "resend_test");
  const resendTransport = await adminPost(admin, totpSecret, "resend_transport", { transport: "resend", confirmed: true });
  ok("Resend guarda y prueba la clave de plataforma y activa el transporte",
    resendSave.status === 200 && resendTest.status === 200 && resendTransport.status === 200 &&
    httpCalls.some((call) => call.path === "/resend/emails" && call.authorization === `Bearer ${sentinel.resendPlatform}`));

  const rawSettings = databaseQuery("SELECT key, value FROM integration_settings ORDER BY key");
  const rawSettingsText = JSON.stringify(rawSettings);
  const encodedSecrets = ["zoho_client_id", "zoho_client_secret", "zoho_refresh_token", "resend_api_key"]
    .every((key) => {
      const row = rawSettings.find((item) => item.key === key);
      return row && !Object.values(sentinel).some((value) => row.value.includes(value));
    });
  const integrationPage = await admin.get("/admin/integraciones");
  const integrationJson = await admin.get("/api/admin/integraciones");
  const auditRows = databaseQuery("SELECT event_type, entity_id, metadata_json FROM audit_events WHERE entity_type IN ('integration_setting', 'integration_test')");
  const auditText = JSON.stringify(auditRows);
  ok("secretos cifrados en SQLite y ausentes de HTML, JSON y bitácora",
    rawSettings.length >= 10 && encodedSecrets &&
    ![...allResponses, integrationPage.text, integrationJson.text, rawSettingsText, auditText].some((text) =>
      Object.values(sentinel).some((value) => text.includes(value))) &&
    auditRows.some((row) => row.event_type === "integracion_actualizada" && row.metadata_json.includes("zoho_client_secret")),
    `settings=${rawSettings.length}, ciphertext=${encodedSecrets}, audit-field=${auditRows.some((row) => row.event_type === "integracion_actualizada" && row.metadata_json.includes("zoho_client_secret"))}`);

  const wrongTargetData = await storagePost(admin, totpSecret, "backup_directory", { directory: path.join(dataDir, "nested-backups") });
  const wrongTargetProject = await storagePost(admin, totpSecret, "backup_directory", { directory: path.join(root, "nested-backups") });
  const wrongTargetRoot = await storagePost(admin, totpSecret, "backup_directory", { directory: path.parse(root).root });
  ok("destinos dentro de datos/proyecto y raíz del disco se rechazan con 400",
    wrongTargetData.status === 400 && wrongTargetProject.status === 400 && wrongTargetRoot.status === 400);

  const setBackup = await storagePost(admin, totpSecret, "backup_directory", { directory: backupDir });
  ok("admin puede configurar una carpeta absoluta de respaldos externa", setBackup.status === 200 && setBackup.json?.directory === backupDir);

  const fakeDocument = addFakeDocuments();
  const storageRead = await admin.get("/api/admin/almacenamiento");
  const docDownload = await admin.get(`/api/documents/${fakeDocument.documentId}`);
  ok("Almacenamiento muestra metadatos por folio sin nombres ni contenido y no permite descarga",
    storageRead.status === 200 && storageRead.json?.byFolio?.some((row) => row.folio === "IDC-DEMO-0001") &&
    ![sentinel.filename, sentinel.storageKey, sentinel.fileContent, "A10_PRIVATE_MISSING_FILENAME.pdf"].some((value) => storageRead.text.includes(value)) &&
    docDownload.status === 403);

  const integrity = await storagePost(admin, totpSecret, "integrity");
  const kinds = new Set((integrity.json?.issues ?? []).map((issue) => issue.kind));
  ok("revisión SHA-256 detecta archivos alterados, faltantes y sin registro",
    integrity.status === 200 && integrity.json?.checked === 2 && integrity.json?.correct === 0 &&
    kinds.has("alterado") && kinds.has("faltante") && kinds.has("sin_registro"));

  const backupResults = [];
  for (let index = 0; index < 8; index += 1) {
    const result = await storagePost(admin, totpSecret, "backup");
    if (result.status !== 200 || result.json?.verified !== true) throw new Error(`Falló el respaldo ${index + 1}: ${result.json?.error ?? result.status}`);
    backupResults.push(result.json);
  }
  const storageAfterBackup = await admin.get("/api/admin/almacenamiento");
  const backups = storageAfterBackup.json?.backups ?? [];
  ok("respaldos verificados incluyen base/manifiesto y retienen solo los últimos siete",
    backupResults.length === 8 && backups.length === 7 && backups.every((item) => item.verified === true));

  const goodBackup = path.join(backupDir, backups[1].id);
  const newestBackup = path.join(backupDir, backups[0].id);
  fs.appendFileSync(path.join(newestBackup, "conecta-agil.sqlite"), "tamper");
  const afterTamper = await admin.get("/api/admin/almacenamiento");
  ok("la lista marca como no íntegro un respaldo alterado",
    afterTamper.status === 200 && afterTamper.json?.backups?.find((item) => item.id === backups[0].id)?.verified === false);

  await stopApp();
  writeRotationConfig(oldKey, newKey);
  const rotationEnv = { ...baseEnv };
  delete rotationEnv.LOCAL_DATA_DIR;
  delete rotationEnv.MFA_ENCRYPTION_KEY;
  delete rotationEnv.MFA_ENCRYPTION_KEY_ANTERIOR;
  const rotationResult = spawnSync(process.execPath, [
    tsx,
    "--tsconfig",
    path.join(root, "tsconfig.json"),
    path.join(root, "scripts", "mfa-rotate-key.ts"),
  ], {
    cwd: rotationConfigDir,
    env: rotationEnv,
    encoding: "utf8",
    timeout: 30_000,
  });
  const rotationOutput = `${rotationResult.stdout ?? ""}${rotationResult.stderr ?? ""}`;
  ok("rotación carga .env.local ficticio y re-cifra MFA e integraciones sin imprimir claves",
    rotationResult.status === 0 && rotationOutput.includes("1 secretos MFA re-cifrados; 4 secretos de integraciones re-cifrados") &&
    ![oldKey, newKey, ...Object.values(sentinel)].some((value) => rotationOutput.includes(value)),
    `exit=${rotationResult.status}, resumen esperado=${rotationOutput.includes("1 secretos MFA re-cifrados; 4 secretos de integraciones re-cifrados")}`);

  await startApp(newKey);
  const rotatedConfig = await admin.get("/api/admin/integraciones");
  const rotatedZoho = await adminPost(admin, totpSecret, "zoho_portals");
  const rotatedResend = await adminPost(admin, totpSecret, "resend_test");
  ok("Zoho y Resend siguen funcionando después de rotar la clave MFA",
    rotatedConfig.status === 200 && rotatedConfig.json?.configuration?.zoho?.clientSecret?.source === "platform" &&
    rotatedZoho.status === 200 && rotatedResend.status === 200 &&
    httpCalls.some((call) => call.path === "/accounts/oauth/v2/token" && parseForm(call.body).refresh_token === sentinel.refreshTokenPlatform) &&
    httpCalls.some((call) => call.path === "/resend/emails" && call.authorization === `Bearer ${sentinel.resendPlatform}`),
    `config=${rotatedConfig.status}, Zoho=${rotatedZoho.status}, Resend=${rotatedResend.status}; rutas=${httpCalls.map((call) => `${call.method} ${call.path}`).join(" | ")}`);

  const webText = `${allResponses.join("\n")}${integrationPage.text}${integrationJson.text}${rotatedConfig.text}`;
  ok("ninguna respuesta contiene claves, códigos ni tokens en claro",
    !Object.values(sentinel).some((value) => webText.includes(value)));

  const captureStorageCounts = prepareConsistentStorageCapture();
  const captureStorage = await admin.get("/api/admin/almacenamiento");
  const folioStorage = captureStorage.json?.byFolio?.find((row) => row.folio === "IDC-DEMO-0001");
  ok("la captura de Almacenamiento usa cifras físicas y por folio coincidentes",
    captureStorage.status === 200 &&
    captureStorage.json?.documentBytes === captureStorageCounts.documentBytes &&
    captureStorageCounts.documentBytes === captureStorageCounts.folioBytes &&
    folioStorage?.sizeBytes === captureStorageCounts.folioBytes,
    `documentos=${captureStorage.json?.documentBytes}, folio=${folioStorage?.sizeBytes}`);

  const browserCookies = Object.entries(admin.cookies).map(([name, value]) => ({ name, value, url: base }));
  fs.mkdirSync(path.join(root, "docs", "reportes", "img"), { recursive: true });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  await context.addCookies(browserCookies);
  const page = await context.newPage();
  await page.goto(`${base}/admin/integraciones`, { waitUntil: "networkidle" });
  const integrationsHtml = await page.locator("body").innerText();
  ok("pantalla de Integraciones muestra estado sin revelar secretos",
    integrationsHtml.includes("Configurada en la plataforma") &&
    !Object.values(sentinel).some((value) => integrationsHtml.includes(value)));
  await page.goto(`${base}/admin/almacenamiento`, { waitUntil: "networkidle" });
  const storagePathInput = page.locator("label").filter({ hasText: "Carpeta de destino" }).locator("input");
  await storagePathInput.fill("D:\\Datos\\Respaldos");
  const storageHtml = await page.locator("body").innerText();
  ok("Almacenamiento no expone nombres de archivo ni documentos",
    storageHtml.includes("IDC-DEMO-0001") &&
    ![sentinel.filename, sentinel.storageKey, sentinel.fileContent, "A10_PRIVATE_MISSING_FILENAME.pdf"].some((value) => storageHtml.includes(value)));
  await page.screenshot({ path: path.join(root, "docs", "reportes", "img", "a10-almacenamiento.png") });
  await page.goto(`${base}/admin/integraciones`, { waitUntil: "networkidle" });
  await page.screenshot({ path: path.join(root, "docs", "reportes", "img", "a10-integraciones.png") });

  page.on("dialog", async (dialog) => {
    if (dialog.type() === "prompt") await dialog.accept("mantenimiento");
    else await dialog.accept();
  });
  await page.getByRole("button", { name: "Desconectar Zoho" }).click();
  const fallbackWarning = "Se borró lo guardado en la plataforma. El servidor todavía tiene credenciales en .env.local; para quitarlas, edítalo en el servidor.";
  await page.getByText(fallbackWarning, { exact: true }).waitFor();
  const disconnectedPage = await page.locator("body").innerText();
  const disconnectedConfiguration = await admin.get("/api/admin/integraciones");
  const serverOnlyNotice = "Configurado en el servidor (.env.local). Para administrarlo desde aquí, reconecta Zoho.";
  ok("desconectar Zoho advierte que las credenciales del servidor siguen activas",
    disconnectedPage.includes(fallbackWarning) &&
    disconnectedPage.includes(serverOnlyNotice) &&
    disconnectedConfiguration.json?.configuration?.zoho?.serverOnly === true,
    `fallback=${disconnectedPage.includes(fallbackWarning)}, server-only=${disconnectedPage.includes(serverOnlyNotice)}, config=${JSON.stringify({
      serverOnly: disconnectedConfiguration.json?.configuration?.zoho?.serverOnly,
      clientId: disconnectedConfiguration.json?.configuration?.zoho?.clientId?.source,
      clientSecret: disconnectedConfiguration.json?.configuration?.zoho?.clientSecret?.source,
      refreshToken: disconnectedConfiguration.json?.configuration?.zoho?.refreshToken?.source,
    })}`);

  await page.getByRole("button", { name: "Limpiar configuración de plataforma" }).click();
  await page.getByText(fallbackWarning, { exact: true }).last().waitFor();
  await page.reload({ waitUntil: "networkidle" });
  const clearedPage = await page.locator("body").innerText();
  const clearedConfiguration = await admin.get("/api/admin/integraciones");
  const fallbackWarningCount = clearedPage.split(fallbackWarning).length - 1;
  ok("limpiar Resend advierte que las credenciales del servidor siguen activas",
    fallbackWarningCount === 2 && clearedConfiguration.json?.configuration?.resend?.serverFallbackWarning === true,
    `warning-count=${fallbackWarningCount}, resend-warning=${clearedConfiguration.json?.configuration?.resend?.serverFallbackWarning}`);
  await browser.close();
  browser = undefined;

  fs.mkdirSync(restoreDir);
  const whileRunning = spawnSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/storage-restore.ts", goodBackup], {
    cwd: root,
    env: { ...baseEnv, LOCAL_DATA_DIR: restoreDir, PORT: String(port) },
    encoding: "utf8",
    timeout: 30_000,
  });
  const whileRunningOutput = `${whileRunning.stdout ?? ""}${whileRunning.stderr ?? ""}`;
  ok("restaurar con el servidor activo se niega", whileRunning.status !== 0 && whileRunningOutput.includes("Detén el servidor"),
    `exit=${whileRunning.status}; mensaje esperado=${whileRunningOutput.includes("Detén el servidor")}; salida=${whileRunningOutput.trim().slice(-300)}`);
  await stopApp();
  const restoreResult = spawnSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "scripts/storage-restore.ts", goodBackup], {
    cwd: root,
    env: { ...baseEnv, MFA_ENCRYPTION_KEY: newKey, LOCAL_DATA_DIR: restoreDir, PORT: String(port) },
    encoding: "utf8",
    timeout: 30_000,
  });
  const previousMatch = `${restoreResult.stdout ?? ""}${restoreResult.stderr ?? ""}`.match(/Los datos anteriores se conservaron en: (.+)/);
  restorePreviousDir = previousMatch?.[1]?.trim() ?? null;
  const restoredDatabase = path.join(restoreDir, "conecta-agil.sqlite");
  const backupDatabase = path.join(goodBackup, "conecta-agil.sqlite");
  const restoredDocument = path.join(restoreDir, "documents", "private-a10-altered.pdf");
  const sourceDocument = path.join(goodBackup, "documents", "private-a10-altered.pdf");
  const restoreFilesExist = fs.existsSync(restoredDatabase) && fs.existsSync(restoredDocument);
  ok("restauración fuera de línea conserva SHA-256 de la base y documentos",
    restoreResult.status === 0 && restoreFilesExist &&
    hashFile(restoredDatabase) === hashFile(backupDatabase) &&
    hashFile(restoredDocument) === hashFile(sourceDocument),
    `exit=${restoreResult.status}; archivos=${restoreFilesExist}; salida=${`${restoreResult.stdout ?? ""}${restoreResult.stderr ?? ""}`.trim().slice(-300)}`);

  ok("las pruebas no hicieron solicitudes a servicios externos",
    httpCalls.length > 0 && (!fs.existsSync(egressLog) || fs.readFileSync(egressLog, "utf8").trim() === ""));
} catch (error) {
  console.error("Error en supervisor-a10-integraciones:", error);
  fail++;
  failures.push("ejecución completa de A10");
} finally {
  if (browser) await browser.close();
  await stopApp();
  if (simulator) await new Promise((resolve) => simulator.close(resolve));
  for (const target of [dataDir, backupDir, restoreDir, restorePreviousDir, rotationConfigDir].filter(Boolean)) {
    try { fs.rmSync(target, { recursive: true, force: true }); } catch {}
  }
  console.log(`RESULTADO: ${pass} ✅ / ${fail} ❌`);
  if (fail > 0) {
    console.error("Fallos:", failures.join(", "));
    process.exitCode = 1;
  }
}
