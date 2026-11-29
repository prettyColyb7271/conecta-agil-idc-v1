import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";

const root = path.resolve(process.argv[2] ?? process.cwd());
if (fs.existsSync(path.join(root, ".env.local"))) {
  throw new Error("La prueba requiere una copia aislada sin .env.local.");
}
const port = 3213;
const base = `http://localhost:${port}`;
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-a10b-cuentas-"));
const dataDir = path.join(tempRoot, "data");
const databasePath = path.join(dataDir, "conecta-agil.sqlite");
const captureDir = path.resolve(process.env.CAPTURAS_DIR?.trim() || path.join(root, "docs", "reporte", "capturas"));
const adminEmail = "seguridad.demo@example.invalid";
const seededPassword = "ConectaLocal-2026!";
const clientEmail = "cliente.a10b@example.invalid";
const clientPhone = "6621234567";
const clientPassword = "Cliente-A10b-Nuevo!2026";
const backupPassword = "Admin-A10b-Respaldo!2026";
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const env = {
  ...process.env,
  APP_MODE: "local",
  NEXT_PUBLIC_MODO: "local",
  LOCAL_DATA_DIR: dataDir,
  MFA_ENCRYPTION_KEY: "a10b".repeat(16),
  MFA_ENCRYPTION_KEY_ANTERIOR: "",
  MFA_REQUIRED_ROLES: "admin_seguridad",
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

let pass = 0;
let fail = 0;
const failures = [];
let server;
let database;
let browser;

function ok(name, condition, detail = "") {
  if (condition) {
    pass++;
    console.log("  ✅", name);
  } else {
    fail++;
    failures.push(name);
    console.log("  ❌", name, detail);
  }
}

function runTsx(script) {
  return spawnSync(process.execPath, [tsx, script], {
    cwd: root,
    env,
    encoding: "utf8",
    timeout: 60_000,
    stdio: "ignore",
  });
}

class Session {
  cookies = {};
  async request(method, route, body) {
    const headers = {};
    if (Object.keys(this.cookies).length) {
      headers.cookie = Object.entries(this.cookies).map(([key, value]) => `${key}=${value}`).join("; ");
    }
    if (body !== undefined) {
      headers.origin = base;
      headers["content-type"] = "application/json";
    }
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

function totp(secret) {
  const step = Math.floor(Date.now() / 30_000);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = crypto.createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  const code = String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
  return { code, step };
}

async function totpAfter(secret, usedStep) {
  while (Math.floor(Date.now() / 30_000) <= usedStep) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return totp(secret).code;
}

async function login(email, password = seededPassword) {
  const session = new Session();
  const response = await session.post("/api/auth/login", { email, password });
  return { session, response };
}

function getDatabase(read) {
  const db = new DatabaseSync(databasePath);
  db.exec("PRAGMA busy_timeout = 5000;");
  try { return read(db); } finally { db.close(); }
}

function isPng1366x768(file) {
  if (!fs.existsSync(file)) return false;
  const image = fs.readFileSync(file);
  return image.length > 100 && image.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
    image.readUInt32BE(16) === 1366 && image.readUInt32BE(20) === 768;
}

function sessionId(session) {
  const token = session.cookies["conecta-session"];
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  return getDatabase((db) => db.prepare("SELECT id FROM sessions WHERE session_token_hash = ?").get(tokenHash)?.id);
}

async function startServer() {
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], {
    cwd: root,
    env,
    stdio: "ignore",
  });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && server.exitCode === null && server.signalCode === null) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return true;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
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

async function createFromLink(admin, input, password) {
  const created = await admin.post("/api/admin/users", { action: "create_account", ...input });
  const token = created.json?.setupUrl && new URL(created.json.setupUrl).searchParams.get("token");
  if (created.status !== 201 || !token) throw new Error(`No se generó el enlace ficticio de ${input.role}.`);
  const setup = await new Session().post("/api/auth/setup-password", { token, newPassword: password });
  return { created, setup, token };
}

try {
  if (!fs.existsSync(path.join(root, "node_modules", "next", "dist", "bin", "next"))) {
    throw new Error("Faltan dependencias en la copia aislada; ejecuta npm ci antes de la prueba.");
  }
  const migrated = runTsx("scripts/db-migrate.ts");
  const seeded = runTsx("scripts/db-seed.ts");
  if (migrated.status !== 0 || seeded.status !== 0) throw new Error("No se pudo preparar la base ficticia aislada.");
  database = new DatabaseSync(databasePath);
  database.exec("PRAGMA busy_timeout = 5000;");
  const seededAdmin = database.prepare("SELECT id FROM users WHERE email = ? AND role = 'admin_seguridad'").get(adminEmail);
  const seededManager = database.prepare("SELECT id FROM users WHERE email = 'coordinador.demo@example.invalid'").get();
  if (!seededAdmin || !seededManager) throw new Error("La semilla ficticia no creó las cuentas administrativas esperadas.");
  database.close();
  database = null;
  if (!await startServer()) throw new Error("No inició el servidor local aislado de A10b.");

  const adminLogin = await login(adminEmail);
  if (adminLogin.response.status !== 200) throw new Error("No inició sesión el admin ficticio.");
  const admin = adminLogin.session;
  const begin = await admin.post("/api/auth/mfa", { action: "begin" });
  const firstTotp = totp(begin.json?.secret ?? "");
  const confirmed = await admin.post("/api/auth/mfa", { action: "confirm", code: firstTotp.code });
  if (begin.status !== 200 || confirmed.status !== 200) throw new Error("No se pudo habilitar OneAuth en el fixture temporal.");
  const adminSecret = begin.json.secret;
  let lastStep = getDatabase((db) => db.prepare("SELECT last_used_step FROM user_mfa WHERE user_id = ?").get(seededAdmin.id).last_used_step);

  const clientCreation = await createFromLink(admin, {
    role: "cliente",
    displayName: "Cliente A10b",
    apellidos: "Apellido Privado",
    email: clientEmail,
    telefonoContacto: clientPhone,
  }, clientPassword);
  const clientSetupToken = clientCreation.token;
  const reusedClientLink = await new Session().post("/api/auth/setup-password", {
    token: clientSetupToken,
    newPassword: "Otra-Cliente-A10b!2026",
  });
  const clientId = clientCreation.created.json?.user?.id;
  ok("alta de Cliente genera enlace único y define la contraseña", clientCreation.created.status === 201 &&
    clientCreation.setup.status === 200 && reusedClientLink.status === 400 &&
    clientCreation.created.json?.user?.status === "activo");

  const clientLoginA = await login(clientEmail, clientPassword);
  const clientLoginB = await login(clientEmail, clientPassword);
  ok("la cuenta nueva puede iniciar sesión y genera dos sesiones independientes", clientLoginA.response.status === 200 &&
    clientLoginB.response.status === 200 && sessionId(clientLoginA.session) !== sessionId(clientLoginB.session));

  const roleChange = await admin.post("/api/admin/users", { action: "change_role", userId: clientId, role: "coordinador_idc" });
  const profileRoleChange = await admin.post("/api/admin/users", { action: "update_profile", userId: clientId, role: "coordinador_idc" });
  const emailChange = await admin.post("/api/admin/users", { action: "update_profile", userId: clientId, email: "nuevo@example.invalid" });
  ok("cambiar rol o correo por API se rechaza con 400", roleChange.status === 400 &&
    profileRoleChange.status === 400 && emailChange.status === 400);

  const adminSessionId = sessionId(admin);
  getDatabase((db) => db.prepare("UPDATE sessions SET mfa_recent_verified_at = ? WHERE id = ?")
    .run(new Date(Date.now() - 6 * 60 * 1000).toISOString(), adminSessionId));
  const editWithoutMfa = await admin.post("/api/admin/users", {
    action: "update_profile", userId: clientId, displayName: "Cliente A10b editado",
    apellidos: "Apellido actualizado", telefonoContacto: "6629876543",
  });
  const beforeEdit = getDatabase((db) => db.prepare("SELECT display_name FROM users WHERE id = ?").get(clientId).display_name);
  ok("editar datos sin OneAuth reciente pide código y no modifica antes de validarlo", editWithoutMfa.status === 428 &&
    editWithoutMfa.json?.mfaRequired === true && beforeEdit === "Cliente A10b");
  const profileCode = await totpAfter(adminSecret, lastStep);
  const editWithMfa = await admin.post("/api/admin/users", {
    action: "update_profile", userId: clientId, displayName: "Cliente A10b editado",
    apellidos: "Apellido actualizado", telefonoContacto: "6629876543", code: profileCode,
  });
  lastStep = getDatabase((db) => db.prepare("SELECT last_used_step FROM user_mfa WHERE user_id = ?").get(seededAdmin.id).last_used_step);
  const profile = getDatabase((db) => db.prepare("SELECT display_name, apellidos, telefono_contacto FROM users WHERE id = ?").get(clientId));
  const profileAudit = getDatabase((db) => db.prepare(
    "SELECT metadata_json FROM audit_events WHERE event_type = 'dato_cuenta_actualizado' AND entity_id = ? ORDER BY created_at DESC LIMIT 1",
  ).get(clientId));
  ok("editar datos con OneAuth guarda campos y audita nombres de campo sin valores", editWithMfa.status === 200 &&
    profile.display_name === "Cliente A10b editado" && profile.apellidos === "Apellido actualizado" &&
    profile.telefono_contacto === "6629876543" && profileAudit &&
    !profileAudit.metadata_json.includes("Apellido actualizado") && !profileAudit.metadata_json.includes("6629876543"));

  getDatabase((db) => db.prepare("UPDATE sessions SET mfa_recent_verified_at = ? WHERE id = ?")
    .run(new Date(Date.now() - 6 * 60 * 1000).toISOString(), adminSessionId));
  const adminWithoutMfa = await admin.post("/api/admin/users", {
    action: "create_account", role: "admin_seguridad", displayName: "Admin Respaldo Uno",
    email: "admin.a10b.1@example.invalid",
  });
  const adminCreateCode = await totpAfter(adminSecret, lastStep);
  const firstBackup = await createFromLink(admin, {
    role: "admin_seguridad",
    displayName: "Admin Respaldo Uno",
    email: "admin.a10b.1@example.invalid",
    code: adminCreateCode,
  }, backupPassword);
  lastStep = getDatabase((db) => db.prepare("SELECT last_used_step FROM user_mfa WHERE user_id = ?").get(seededAdmin.id).last_used_step);
  const secondBackup = await createFromLink(admin, {
    role: "admin_seguridad",
    displayName: "Admin Respaldo Dos",
    email: "admin.a10b.2@example.invalid",
  }, backupPassword);
  const fourthAdmin = await admin.post("/api/admin/users", {
    action: "create_account", role: "admin_seguridad", displayName: "Admin excedente",
    email: "admin.a10b.3@example.invalid",
  });
  const activeAdminCount = getDatabase((db) => db.prepare(
    "SELECT COUNT(*) AS count FROM users WHERE role = 'admin_seguridad' AND status = 'activo'",
  ).get().count);
  ok("administrador de respaldo exige OneAuth reciente y limita el total a tres", adminWithoutMfa.status === 428 &&
    adminWithoutMfa.json?.mfaRequired === true && firstBackup.created.status === 201 &&
    firstBackup.setup.status === 200 && secondBackup.created.status === 201 && fourthAdmin.status === 409 &&
    activeAdminCount === 3,
  `first=${firstBackup.created.status}/${firstBackup.setup.status}, second=${secondBackup.created.status}/${secondBackup.setup.status}, fourth=${fourthAdmin.status}, active=${activeAdminCount}`);

  const secondBackupId = secondBackup.created.json.user.id;
  getDatabase((db) => db.prepare("UPDATE users SET status = 'baja' WHERE id = ?").run(secondBackupId));
  getDatabase((db) => db.prepare("UPDATE sessions SET mfa_recent_verified_at = ? WHERE id = ?")
    .run(new Date(Date.now() - 6 * 60 * 1000).toISOString(), adminSessionId));
  const reactivateWithoutMfa = await admin.post("/api/admin/users", {
    action: "reactivate", userId: secondBackupId,
  });
  const thirdAdminCode = await totpAfter(adminSecret, lastStep);
  const thirdBackup = await admin.post("/api/admin/users", {
    action: "create_account", role: "admin_seguridad", displayName: "Admin Respaldo Tres",
    email: "admin.a10b.3@example.invalid", code: thirdAdminCode,
  });
  lastStep = getDatabase((db) => db.prepare("SELECT last_used_step FROM user_mfa WHERE user_id = ?").get(seededAdmin.id).last_used_step);
  const reactivateCode = await totpAfter(adminSecret, lastStep);
  const reactivateAtLimit = await admin.post("/api/admin/users", {
    action: "reactivate", userId: secondBackupId, code: reactivateCode,
  });
  const afterReactivation = getDatabase((db) => ({
    status: db.prepare("SELECT status FROM users WHERE id = ?").get(secondBackupId).status,
    activeAdmins: db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin_seguridad' AND status = 'activo'").get().count,
  }));
  ok("reactivar admin exige OneAuth y no supera el límite dentro de la transacción",
    reactivateWithoutMfa.status === 428 && reactivateWithoutMfa.json?.mfaRequired === true &&
    thirdBackup.status === 201 && reactivateAtLimit.status === 409 &&
    reactivateAtLimit.json?.error === "No se pueden tener más de 3 administradores activos." &&
    afterReactivation.status === "baja" && afterReactivation.activeAdmins === 3,
  `withoutMfa=${reactivateWithoutMfa.status}, third=${thirdBackup.status}, atLimit=${reactivateAtLimit.status}, active=${afterReactivation.activeAdmins}`);

  const backupId = firstBackup.created.json.user.id;
  const backupLogin = await login("admin.a10b.1@example.invalid", backupPassword);
  const beforeBackupMfa = await backupLogin.session.get("/api/admin/users");
  const backupMfaBegin = await backupLogin.session.post("/api/auth/mfa", { action: "begin" });
  const backupMfaCode = totp(backupMfaBegin.json?.secret ?? "");
  const backupMfaConfirm = await backupLogin.session.post("/api/auth/mfa", { action: "confirm", code: backupMfaCode.code });
  const afterBackupMfa = await backupLogin.session.get("/api/admin/users");
  ok("admin de respaldo no administra antes de vincular OneAuth y sí después", backupLogin.response.status === 200 &&
    beforeBackupMfa.status === 403 && backupMfaBegin.status === 200 && backupMfaConfirm.status === 200 &&
    afterBackupMfa.status === 200 && Boolean(backupId),
  `login=${backupLogin.response.status}, before=${beforeBackupMfa.status}, begin=${backupMfaBegin.status}, confirm=${backupMfaConfirm.status}, after=${afterBackupMfa.status}`);

  getDatabase((db) => db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?")
    .run("2026-11-29T08:30:00.000Z", clientId));
  const accountCsv = await admin.get("/api/admin/users?format=csv");
  ok("CSV enmascara contactos y formatea último acceso en hora de Hermosillo", accountCsv.status === 200 &&
    accountCsv.text.includes('"nombre","rol","estado","mfa","ultimo_acceso"') &&
    !accountCsv.text.includes(clientEmail) && !accountCsv.text.includes(clientPhone) &&
    !accountCsv.text.includes("telefono_contacto") && accountCsv.text.includes('"29/11/2026 01:30"'),
  `status=${accountCsv.status}, headers=${accountCsv.text.split("\r\n")[0]}`);
  const clientCsvFilter = await admin.get("/api/admin/users?format=csv&role=cliente&status=activo");
  const pendingMfaCsvFilter = await admin.get("/api/admin/users?format=csv&mfaPending=1");
  ok("los filtros de rol, estado y MFA pendiente se aplican al CSV", clientCsvFilter.status === 200 &&
    clientCsvFilter.text.includes('"Cliente A10b editado"') && !clientCsvFilter.text.includes('"Admin Respaldo Uno"') &&
    pendingMfaCsvFilter.status === 200 && pendingMfaCsvFilter.text.includes('"Admin Respaldo Dos"') &&
    !pendingMfaCsvFilter.text.includes('"Admin Respaldo Uno"'));

  const clientIdSessions = await admin.get(`/api/admin/users/access?userId=${encodeURIComponent(clientId)}`);
  const accountEventsContainLogin = clientIdSessions.json?.events?.some((event) => event.eventType === "login_ok");
  const accountEventsExcludeUserAgent = !clientIdSessions.text.includes("user_agent") && !clientIdSessions.text.includes("user-agent");
  const clientSessionAId = sessionId(clientLoginA.session);
  const closeOne = await admin.post("/api/admin/users/access", { userId: clientId, sessionId: clientSessionAId });
  const accessAfterClose = await admin.get(`/api/admin/users/access?userId=${encodeURIComponent(clientId)}`);
  const revokedSession = getDatabase((db) => db.prepare("SELECT revoked_at FROM sessions WHERE id = ?").get(clientSessionAId));
  ok("Accesos muestra sesiones/eventos y cerrar una sesión conserva la otra", clientIdSessions.status === 200 &&
    clientIdSessions.json?.sessions?.length === 2 && accountEventsContainLogin && accountEventsExcludeUserAgent && closeOne.status === 200 &&
    revokedSession?.revoked_at && accessAfterClose.json?.sessions?.length === 1 &&
    (await clientLoginA.session.get("/api/auth/mfa")).status === 401 &&
    (await clientLoginB.session.get("/api/auth/mfa")).status === 200);

  const managerLogin = await login("coordinador.demo@example.invalid");
  const managerAccess = await managerLogin.session.get(`/api/admin/users/access?userId=${encodeURIComponent(clientId)}`);
  const clientAccess = await clientLoginB.session.get(`/api/admin/users/access?userId=${encodeURIComponent(clientId)}`);
  ok("Gestor IDC y Cliente reciben 403 en el panel de accesos", managerLogin.response.status === 200 &&
    managerAccess.status === 403 && clientAccess.status === 403);

  browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await context.addCookies(Object.entries(admin.cookies).map(([name, value]) => ({ name, value, url: base })));
  const page = await context.newPage();
  await page.goto(`${base}/admin/usuarios`, { waitUntil: "networkidle" });
  const renderedCopy = await page.locator("body").innerText();
  ok("Cuentas muestra la explicación de baja y nueva alta al cambiar de rol",
    renderedCopy.includes("Para cambiar el rol de una persona, da de baja la cuenta (con reasignación si aplica) y crea una nueva con el rol correcto. El historial de ambas se conserva."));
  await page.addStyleTag({ content: "#a10b-role-permissions, #a10b-create-manager, #a10b-create-account { display: none !important; }" });
  await page.getByRole("heading", { name: "Cuentas locales", exact: true }).waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  const headerParagraphs = page.locator("header p");
  if (await headerParagraphs.count() > 1) await headerParagraphs.nth(1).evaluate((element) => element.remove());
  fs.mkdirSync(captureDir, { recursive: true });
  const filtersCapture = path.join(captureDir, "a10b-cuentas-filtros.png");
  await page.screenshot({ path: filtersCapture });
  const filterViewText = await page.locator("body").innerText();
  const filtersCaptureValid = isPng1366x768(filtersCapture);
  const countersVisible = await page.locator("#a10b-account-counters").isVisible();
  const filtersVisible = await page.locator("#a10b-account-list select").count() >= 2 &&
    await page.locator("#a10b-account-list select").nth(1).isVisible();
  const normalizedFilterText = filterViewText.toLocaleLowerCase("es-MX");
  const statusCountersVisible = normalizedFilterText.includes("cuentas activas") && normalizedFilterText.includes("de baja");
  const knownSecrets = [
    clientCreation.token, clientCreation.created.json.setupUrl, clientPassword, backupPassword, seededPassword,
    firstTotp.code, profileCode, adminCreateCode, thirdAdminCode, reactivateCode, backupMfaCode.code,
  ].filter((value) => typeof value === "string" && value.length > 0);
  const filterHtml = await page.content();
  const noLinkOrCode = !knownSecrets.some((value) => filterViewText.includes(value) || filterHtml.includes(value)) &&
    await page.locator('svg[title*="QR"], svg[aria-label*="QR"], img[src^="data:image"], canvas').count() === 0;
  ok("Imagen 32 muestra contadores y filtros A10b a 1366×768 sin enlace de alta",
    filtersCaptureValid && countersVisible && filtersVisible && statusCountersVisible && noLinkOrCode,
  `png=${filtersCaptureValid}, counters=${countersVisible}, filters=${filtersVisible}, statuses=${statusCountersVisible}, safe=${noLinkOrCode}`);

  const clientRow = page.locator("#a10b-account-list li").filter({ hasText: "Cliente A10b editado" });
  await clientRow.getByRole("button", { name: "Accesos", exact: true }).click();
  await page.getByRole("heading", { name: "Sesiones activas (1)", exact: true }).waitFor();
  const accessViewText = await page.locator("body").innerText();
  const accessHtml = await page.content();
  const accessCapture = path.join(captureDir, "a10b-accesos-cuenta.png");
  await page.screenshot({ path: accessCapture });
  ok("Imagen 33 muestra sesiones y eventos de Accesos a 1366×768 sin enlace de alta",
    isPng1366x768(accessCapture) &&
    accessViewText.includes("Últimos 20 eventos de acceso") &&
    !knownSecrets.some((value) => accessViewText.includes(value) || accessHtml.includes(value)) &&
    await page.locator('svg[title*="QR"], svg[aria-label*="QR"], img[src^="data:image"], canvas').count() === 0);
  await context.close();
  await browser.close();
  browser = null;

  if (fail) console.error(`\nRESULTADO A10b: ${pass} ✅ / ${fail} ❌`);
  else console.log(`\nRESULTADO A10b: ${pass} ✅ / 0 ❌`);
  if (failures.length) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  if (database) database.close();
  if (browser) await browser.close();
  await stopServer();
  fs.rmSync(tempRoot, { recursive: true, force: true });
}
