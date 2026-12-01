import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";

const root = path.resolve(process.argv[2] ?? process.cwd());
if (fs.existsSync(path.join(root, ".env.local"))) throw new Error("La prueba requiere una copia aislada sin .env.local.");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-d1c-barra-"));
const port = 3220;
const base = `http://localhost:${port}`;
const env = {
  ...process.env,
  APP_MODE: "local",
  NEXT_PUBLIC_MODO: "local",
  LOCAL_DATA_DIR: temp,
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
let database;
let server;
let browser;
let serverOutput = "";
let passed = 0;
let failed = 0;

function check(label, condition) {
  if (condition) passed += 1;
  else failed += 1;
  console.log(`  ${condition ? "✅" : "❌"} ${label}`);
}

async function availablePort() {
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", () => reject(new Error(`Puerto de prueba ${port} no disponible.`)));
    probe.listen(port, "::", () => probe.close(resolve));
  });
}

const sessionRoles = {
  cliente: "cliente",
  gestor: "coordinador_idc",
  admin: "admin_seguridad",
  cfe: "gestor_tramites_cfe",
};

async function openRolePage(role, name, route, viewport = { width: 1366, height: 768 }) {
  const context = await browser.newContext({ viewport });
  await context.addCookies([{ name: "conecta-session", value: tokens[role], url: base }]);
  const page = await context.newPage();
  const messagePolls = [];
  page.on("request", (request) => {
    if (request.method() === "GET" && new URL(request.url()).pathname === "/api/mensajes/no-leidos") messagePolls.push(request.url());
  });
  const initialMessagePoll = role === "cliente" || role === "gestor"
    ? page.waitForResponse((response) => new URL(response.url()).pathname === "/api/mensajes/no-leidos")
    : null;
  await page.addInitScript(({ sessionName, sessionRole }) => {
    localStorage.setItem("conecta-session", JSON.stringify({ name: sessionName, role: sessionRole }));
  }, { sessionName: name, sessionRole: sessionRoles[role] });
  await page.goto(`${base}${route}`);
  if (initialMessagePoll) await initialMessagePoll;
  await page.getByRole("banner").waitFor();
  await page.getByRole("button", { name: /^Notificaciones,/ }).waitFor();
  return { context, messagePolls, page };
}

const tokens = {};

try {
  await availablePort();
  execFileSync(process.execPath, [path.join(root, "node_modules", "tsx", "dist", "cli.mjs"), "scripts/db-migrate.ts"], {
    cwd: root,
    env,
    stdio: "ignore",
  });
  database = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  database.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000");
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 3_600_000).toISOString();
  const users = [
    ["cliente", "cliente", "Empresa Solar Ficticia"],
    ["gestor", "coordinador_idc", "Usuario Gestor IDC"],
    ["admin", "admin_seguridad", "Admin Seguridad"],
    ["cfe", "gestor_tramites_cfe", "Gestor Trámites CFE"],
  ];
  const insertUser = database.prepare("INSERT INTO users (id, email, display_name, role, status, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, 'activo', 'fixture', ?, ?)");
  const insertSession = database.prepare("INSERT INTO sessions (id, user_id, session_token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)");
  for (const [id, role, name] of users) {
    insertUser.run(id, `${id}@example.invalid`, name, role, now, now);
    tokens[id] = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(tokens[id]).digest("hex");
    insertSession.run(`session-${id}`, id, tokenHash, expires, now, now);
    for (const index of [1, 2]) {
      database.prepare(`INSERT INTO notifications
        (id, user_id, type, priority, title, body, read_at, created_at)
        VALUES (?, ?, 'fixture', 'normal', ?, ?, NULL, ?)`)
        .run(`notification-${id}-${index}`, id, `Aviso ficticio ${index}`, `Contenido ficticio para ${name}.`, now);
    }
    database.prepare(`INSERT INTO notifications
      (id, user_id, type, priority, title, body, read_at, created_at)
      VALUES (?, ?, 'fixture', 'normal', 'Aviso leído ficticio', 'No cuenta en el contador.', ?, ?)`)
      .run(`notification-${id}-read`, id, now, now);
  }
  database.prepare(`INSERT INTO password_recovery_requests (id, email, status, requested_at, account_exists)
    VALUES ('recovery-pending', 'cliente@example.invalid', 'pendiente', ?, 1)`).run(now);
  database.prepare(`INSERT INTO user_mfa
    (user_id, secret_ciphertext, secret_iv, secret_auth_tag, enabled_at, last_used_step, created_at, updated_at)
    VALUES ('admin', 'fixture', 'fixture', 'fixture', ?, NULL, ?, ?)`).run(now, now, now);
  database.prepare(`INSERT INTO expedientes
    (id, folio, tramite, nivel_tension, habilitado, cliente_id, gestor_id, created_at, updated_at)
    VALUES ('exp-d1c', 'IDC-DEMO-D1C', 'interconexion_fv_mt', 'MT', 1, 'cliente', 'gestor', ?, ?)`)
    .run(now, now);
  const insertMessage = database.prepare(`INSERT INTO expediente_mensajes
    (id, expediente_id, autor_id, autor_rol, cuerpo, created_at, leido_cliente_at, leido_idc_at)
    VALUES (?, 'exp-d1c', ?, ?, ?, ?, ?, ?)`);
  insertMessage.run("msg-to-client", "gestor", "coordinador_idc", "Mensaje ficticio para Cliente.", now, null, now);
  insertMessage.run("msg-to-manager", "cliente", "cliente", "Mensaje ficticio para Gestor.", now, now, null);

  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });
  let ready = false;
  for (let attempt = 0; attempt < 100 && server.exitCode === null; attempt += 1) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) { ready = true; break; }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!ready) throw new Error(`No inició el servidor aislado D1c.\n${serverOutput.slice(-4000)}`);

  browser = await chromium.launch({ channel: "msedge", headless: true });
  const client = await openRolePage("cliente", "Empresa Solar Ficticia", "/portal");
  const clientPage = client.page;
  check("El menú, el encabezado y el botón flotante comparten un solo sondeo inicial", client.messagePolls.length === 1);
  const clientNotification = clientPage.getByRole("button", { name: "Notificaciones, 2 sin leer" });
  const clientMessages = clientPage.getByRole("button", { name: "Mensajes, 1 sin leer", exact: true });
  const clientHelp = clientPage.getByRole("button", { name: "Ayuda" });
  const clientAccount = clientPage.getByRole("button", { name: "Menú de Empresa Solar Ficticia" });
  check("El Cliente ve campana, globo, ayuda, idioma, tema e iniciales",
    await clientPage.getByRole("banner").locator("button").count() === 6 &&
    await clientNotification.isVisible() && await clientMessages.isVisible() &&
    await clientHelp.isVisible() && await clientAccount.innerText() === "ES");
  check("El header ofrece un botón de tema, un selector de idioma y ningún botón anterior de Notificaciones",
    await clientPage.getByRole("banner").locator('button[data-tema-toggle]').count() === 1 &&
    await clientPage.getByRole("banner").locator('button[aria-label="Cambiar a inglés"]').count() === 1 &&
    await clientPage.getByRole("banner").locator("button").filter({ hasText: "Notificaciones" }).count() === 0);

  const clientNotificationsResponse = await fetch(`${base}/api/notifications`, { headers: { cookie: `conecta-session=${tokens.cliente}` } });
  const clientNotificationsBody = await clientNotificationsResponse.json();
  await clientNotification.click();
  const clientNotificationPanel = clientPage.locator("#toolbar-notifications-dropdown");
  await clientNotificationPanel.getByText("Aviso ficticio 1").waitFor();
  check("La campana cuenta solo avisos no leídos y al abrir muestra su lista",
    clientNotificationsResponse.ok && clientNotificationsBody.notifications.filter((item) => !item.read_at).length === 2 &&
    await clientNotificationPanel.getByText("Aviso ficticio 2").isVisible());
  await clientPage.keyboard.press("Escape");
  check("Escape cierra la campana y devuelve el foco al icono",
    await clientNotificationPanel.count() === 0 &&
    await clientPage.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Notificaciones, 2 sin leer"));
  await clientHelp.click();
  const helpPanel = clientPage.locator("#toolbar-help-dropdown");
  check("Preguntas frecuentes del Cliente lleva a /portal/mensajes",
    await helpPanel.getByRole("link", { name: "Preguntas frecuentes" }).getAttribute("href") === "/portal/mensajes");
  check("Escríbenos aparece en la ayuda", await helpPanel.getByRole("button", { name: "Escríbenos" }).isVisible());
  const clientHeaderText = await clientPage.getByRole("banner").innerText();
  const confirmationMarker = clientHeaderText.match(/.{0,40}\[CONFIRMAR.{0,40}/)?.[0];
  if (confirmationMarker) console.log(`  Texto pendiente visible: ${confirmationMarker}`);
  check("No se muestran marcas [CONFIRMAR]", !confirmationMarker);
  await clientPage.keyboard.press("Escape");
  check("Escape en Ayuda devuelve el foco a su icono",
    await clientPage.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Ayuda"));
  await clientHelp.click();
  await helpPanel.getByRole("button", { name: "Escríbenos" }).click();
  const clientChat = clientPage.getByRole("dialog", { name: "Mensajes" });
  await clientChat.getByRole("log").getByText("Mensaje ficticio para Cliente.").waitFor();
  check("Escríbenos abre la conversación flotante del Cliente", await clientChat.isVisible());
  check("El globo y el botón flotante comparten el contador",
    (await clientPage.getByRole("banner").locator('button[aria-label^="Mensajes,"]').getAttribute("aria-label"))?.match(/Mensajes, (\d+) sin leer/)?.[1] ===
    (await clientPage.getByRole("button", { name: /^Abrir mensajes,/ }).getAttribute("aria-label"))?.match(/Abrir mensajes, (\d+) sin leer/)?.[1]);

  await clientAccount.click();
  const accountPanel = clientPage.locator("#toolbar-account-dropdown");
  check("El menú de cuenta muestra nombre, rol y rutas disponibles",
    await accountPanel.getByText("Empresa Solar Ficticia", { exact: true }).isVisible() &&
    await accountPanel.getByText("Cliente", { exact: true }).isVisible() &&
    await accountPanel.getByRole("link", { name: "Mi cuenta" }).getAttribute("href") === "/cuenta" &&
    await accountPanel.getByRole("link", { name: "Mi seguridad" }).getAttribute("href") === "/seguridad");
  await accountPanel.getByRole("link", { name: "Mi cuenta" }).click();
  await clientPage.waitForURL("**/cuenta");
  await clientPage.goto(`${base}/portal`);
  await clientPage.getByRole("button", { name: "Menú de Empresa Solar Ficticia" }).click();
  await clientPage.locator("#toolbar-account-dropdown").getByRole("link", { name: "Mi seguridad" }).click();
  await clientPage.waitForURL("**/seguridad");
  check("Mi cuenta y Mi seguridad navegan a sus rutas", new URL(clientPage.url()).pathname === "/seguridad");

  const manager = await openRolePage("gestor", "Usuario Gestor IDC", "/gestor");
  const managerPage = manager.page;
  await managerPage.getByRole("button", { name: "Mensajes, 1 sin leer", exact: true }).waitFor();
  const managerNotification = managerPage.getByRole("button", { name: "Notificaciones, 2 sin leer" });
  const managerMessages = managerPage.getByRole("button", { name: "Mensajes, 1 sin leer", exact: true });
  const managerHelp = managerPage.getByRole("button", { name: "Ayuda" });
  const managerAccount = managerPage.getByRole("button", { name: "Menú de Usuario Gestor IDC" });
  check("El Gestor ve seis iconos (con idioma y tema) y sus iniciales",
    await managerPage.getByRole("banner").locator("button").count() === 6 &&
    await managerNotification.isVisible() && await managerMessages.isVisible() &&
    await managerHelp.isVisible() && await managerAccount.innerText() === "UG");
  await managerNotification.click();
  const recoveryPage = await openRolePage("admin", "Admin Seguridad", "/admin");
  const recoveryLink = recoveryPage.page.locator("#toolbar-notifications-dropdown a[href='/admin/recuperacion']");
  const adminNotification = recoveryPage.page.getByRole("button", { name: "Notificaciones, 3 sin leer" });
  await adminNotification.click();
  await recoveryLink.waitFor();
  check("Admin ve campana, idioma, tema e iniciales e incluye recuperaciones pendientes en el contador",
    await recoveryPage.page.getByRole("banner").locator("button").count() === 4 &&
    await recoveryPage.page.getByRole("banner").locator('button[aria-label="Ayuda"], button[aria-label^="Mensajes,"]').count() === 0 &&
    await recoveryLink.isVisible());
  if (process.env.CAPTURAS === "1") {
    const output = path.resolve(process.env.CAPTURAS_DIR ?? path.join(root, "docs", "reporte", "capturas"));
    fs.mkdirSync(output, { recursive: true });
    await recoveryPage.page.keyboard.press("Escape");
    await recoveryPage.page.goto(`${base}/admin`);
    check("La captura administrativa permanece en /admin", new URL(recoveryPage.page.url()).pathname === "/admin");
    await recoveryPage.page.screenshot({ path: path.join(output, "47-d1c-barra-admin.png") });
  }

  const cfe = await openRolePage("cfe", "Gestor Trámites CFE", "/seguridad");
  check("gestor_tramites_cfe ve campana, idioma, tema e iniciales",
    await cfe.page.getByRole("banner").locator("button").count() === 4 &&
    await cfe.page.getByRole("banner").locator('button[aria-label="Ayuda"], button[aria-label^="Mensajes,"]').count() === 0);
  await managerHelp.click();
  const managerHelpPanel = managerPage.locator("#toolbar-help-dropdown");
  await managerHelpPanel.getByText("Preguntas frecuentes", { exact: true }).click();
  const faqQuestions = managerHelpPanel.locator("details details");
  check("La ayuda del Gestor lista las seis FAQ sin marcas [CONFIRMAR]",
    await faqQuestions.count() === 6 && !(await managerPage.getByRole("banner").innerText()).includes("[CONFIRMAR"));
  await managerPage.keyboard.press("Escape");
  await managerMessages.click();
  const managerChat = managerPage.getByRole("dialog", { name: "Mensajes" });
  await managerChat.getByRole("button", { name: /IDC-DEMO-D1C/ }).waitFor();
  check("El globo abre la lista del Gestor y comparte el contador del botón flotante sin segundo polling",
    await managerChat.isVisible() && manager.messagePolls.length === 1 &&
    (await managerMessages.getAttribute("aria-label"))?.match(/Mensajes, (\d+) sin leer/)?.[1] ===
    (await managerPage.getByRole("button", { name: /^Abrir mensajes,/ }).getAttribute("aria-label"))?.match(/Abrir mensajes, (\d+) sin leer/)?.[1]);
  await managerAccount.click();
  const managerAccountPanel = managerPage.locator("#toolbar-account-dropdown");
  check("El menú del Gestor conserva Mi cuenta y Mi seguridad",
    await managerAccountPanel.getByRole("link", { name: "Mi cuenta" }).getAttribute("href") === "/cuenta" &&
    await managerAccountPanel.getByRole("link", { name: "Mi seguridad" }).getAttribute("href") === "/seguridad");
  await managerPage.keyboard.press("Escape");
  await managerNotification.click();
  await managerHelp.click();
  check("Solo permanece abierto un desplegable de la barra",
    await managerPage.locator("#toolbar-notifications-dropdown").count() === 0 &&
    await managerPage.locator("#toolbar-help-dropdown").count() === 1);
  await managerPage.locator("main").click();
  check("Un clic fuera cierra el desplegable",
    await managerPage.locator("#toolbar-help-dropdown").count() === 0);

  database.prepare("DELETE FROM user_mfa WHERE user_id = 'admin'").run();
  const blockedAdmin = await openRolePage("admin", "Admin Seguridad", "/seguridad");
  const blockedPage = blockedAdmin.page;
  const blockedNotification = blockedPage.getByRole("button", { name: "Notificaciones, 0 sin leer" });
  const blockedAccount = blockedPage.getByRole("button", { name: "Menú de Admin Seguridad" });
  check("Antes de OneAuth los iconos de navegación se desactivan y las iniciales siguen activas",
    await blockedNotification.isDisabled() && await blockedAccount.isEnabled() &&
    await blockedPage.getByRole("banner").locator('button[aria-label="Ayuda"], button[aria-label^="Mensajes,"]').count() === 0);
  await blockedAccount.click();
  const blockedPanel = blockedPage.locator("#toolbar-account-dropdown");
  check("En navegación bloqueada Cerrar sesión sigue disponible y los enlaces de cuenta se desactivan",
    await blockedPanel.getByRole("button", { name: "Cerrar sesión" }).isEnabled() &&
    await blockedPanel.locator('[aria-disabled="true"]').getByText("Mi seguridad").isVisible());
  await blockedPage.setViewportSize({ width: 390, height: 844 });
  const blockedLanguage = blockedPanel.getByRole("button", { name: "Cambiar a inglés" });
  const blockedEnabled = await blockedLanguage.isVisible() && await blockedLanguage.isEnabled();
  await blockedLanguage.click();
  await blockedPage.waitForFunction(() => document.documentElement.lang === "en");
  await blockedPage.locator('button[aria-controls="toolbar-account-dropdown"]').click();
  await blockedPage.locator("#toolbar-account-dropdown").getByRole("button", { name: "Switch to Spanish" }).click();
  await blockedPage.waitForFunction(() => document.documentElement.lang === "es");
  check("Antes de OneAuth, el selector móvil del menú permite cambiar de idioma y regresar", blockedEnabled);
  await blockedPage.locator('button[aria-controls="toolbar-account-dropdown"]').click();
  await blockedPanel.getByRole("button", { name: "Cerrar sesión" }).click();
  await blockedPage.waitForURL(`${base}/`);
  await blockedPage.goto(`${base}/gestor`);
  check("Cerrar sesión desde iniciales revoca la sesión y /gestor vuelve al login",
    new URL(blockedPage.url()).pathname === "/");

  const mobile = await openRolePage("cliente", "Empresa Solar Ficticia", "/portal", { width: 390, height: 844 });
  const mobilePage = mobile.page;
  await mobilePage.waitForTimeout(100);
  const noHorizontalScroll = await mobilePage.evaluate(() =>
    document.documentElement.scrollWidth <= window.innerWidth && document.body.scrollWidth <= window.innerWidth);
  const mobileButtons = await mobilePage.getByRole("banner").locator("button:visible").evaluateAll((buttons) =>
    buttons.map((button) => [button.offsetWidth, button.offsetHeight]));
  check("En celular la barra conserva cinco iconos de 36 × 36, sin selector de idioma visible",
    mobileButtons.length === 5 && mobileButtons.every(([width, height]) => width === 36 && height === 36) &&
    await mobilePage.getByRole("banner").getByRole("button", { name: "Cambiar a inglés" }).count() === 0);
  await mobilePage.getByRole("button", { name: "Menú de Empresa Solar Ficticia" }).click();
  const mobilePanel = mobilePage.locator("#toolbar-account-dropdown");
  const mobileFits = await mobilePanel.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return bounds.left >= 0 && bounds.right <= window.innerWidth;
  });
  check("A 390 × 844 no hay scroll horizontal y el desplegable cabe en pantalla", noHorizontalScroll && mobileFits);

  if (process.env.CAPTURAS === "1") {
    const output = path.resolve(process.env.CAPTURAS_DIR ?? path.join(root, "docs", "reporte", "capturas"));
    fs.mkdirSync(output, { recursive: true });
    await managerPage.goto(`${base}/gestor`);
    await managerPage.getByRole("button", { name: /^Notificaciones,/ }).click();
    await managerPage.screenshot({ path: path.join(output, "45-d1c-barra-gestor-notificaciones.png") });
    await clientPage.goto(`${base}/portal`);
    const clientChatWindow = clientPage.getByRole("dialog", { name: "Mensajes" });
    if (await clientChatWindow.isVisible()) {
      await clientChatWindow.getByRole("button", { name: "Cerrar mensajes" }).click();
    }
    await clientPage.getByRole("button", { name: "Menú de Empresa Solar Ficticia" }).click();
    await clientPage.screenshot({ path: path.join(output, "46-d1c-barra-cliente-cuenta.png") });
    await mobilePage.goto(`${base}/portal`);
    await mobilePage.screenshot({ path: path.join(output, "48-d1c-barra-movil.png") });
    check("Se generaron las capturas D1c 45–48", [45, 46, 47, 48].every((number) =>
      fs.existsSync(path.join(output, `${number}-d1c-barra-${number === 45 ? "gestor-notificaciones" : number === 46 ? "cliente-cuenta" : number === 47 ? "admin" : "movil"}.png`))));
  }

  await client.context.close();
  await manager.context.close();
  await recoveryPage.context.close();
  await cfe.context.close();
  await blockedAdmin.context.close();
  await mobile.context.close();
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la prueba aislada D1c:", error);
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
  }
  database?.close();
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
