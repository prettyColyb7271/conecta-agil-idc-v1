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
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-d1-chat-"));
const port = 3218;
const base = `http://localhost:${port}`;
const env = {
  ...process.env,
  APP_MODE: "local", NEXT_PUBLIC_MODO: "local", LOCAL_DATA_DIR: temp,
  MFA_REQUIRED_ROLES: "admin_seguridad", EMAIL_TRANSPORT: "file", ZOHO_TRANSPORT: "file",
  EMAIL_FROM: "Conecta Agil <no-reply@example.invalid>",
  RESEND_API_KEY: "", ZOHO_CLIENT_ID: "", ZOHO_CLIENT_SECRET: "", ZOHO_REFRESH_TOKEN: "",
  PUBLIC_BASE_URL: "", ALLOWED_ORIGINS: "",
};
let db;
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
async function request(user, expediente, method = "GET", body, query = "", origin = base) {
  const headers = { origin };
  if (user) headers.cookie = `conecta-session=${user}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(`${base}/api/expedientes/${expediente}/mensajes${query}`, {
    method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: await response.json() };
}

try {
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", () => reject(new Error("Puerto de prueba 3218 no disponible.")));
    probe.listen(port, "::", () => probe.close(resolve));
  });
  execFileSync(process.execPath, [path.join(root, "node_modules", "tsx", "dist", "cli.mjs"), "scripts/db-migrate.ts"], { cwd: root, env, stdio: "ignore" });
  db = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000");
  const now = new Date().toISOString();
  const expires = new Date(Date.now() + 3_600_000).toISOString();
  const insertUser = db.prepare("INSERT INTO users (id, email, display_name, role, status, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, 'activo', 'fixture', ?, ?)");
  const insertSession = db.prepare("INSERT INTO sessions (id, user_id, session_token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)");
  const tokens = {};
  for (const [id, role] of [["a", "cliente"], ["b", "cliente"], ["g1", "coordinador_idc"], ["g2", "coordinador_idc"], ["admin", "admin_seguridad"]]) {
    insertUser.run(id, `${id}@example.invalid`, `Usuario ${id}`, role, now, now);
    tokens[id] = crypto.randomBytes(32).toString("hex");
    const hash = crypto.createHash("sha256").update(tokens[id]).digest("hex");
    insertSession.run(`session-${id}`, id, hash, expires, now, now);
  }
  const insertExpediente = db.prepare("INSERT INTO expedientes (id, folio, tramite, nivel_tension, habilitado, cliente_id, gestor_id, created_at, updated_at) VALUES (?, ?, 'interconexion_fv_mt', 'MT', 1, ?, 'g1', ?, ?)");
  insertExpediente.run("exp-a", "FICTICIO-A", "a", now, now);
  insertExpediente.run("exp-b", "FICTICIO-B", "b", now, now);
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });
  let ready = false;
  for (let attempt = 0; attempt < 100 && server.exitCode === null; attempt += 1) {
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!ready) throw new Error("No inició el servidor aislado de D1.");

  const first = await request(tokens.a, "exp-a", "POST", { cuerpo: "  texto ficticio\r\nsegunda\x00 línea  " });
  const pendientesAntes = await (await fetch(`${base}/api/gestor/pendientes?scope=all`, { headers: { cookie: `conecta-session=${tokens.g1}` } })).json();
  const reply = await request(tokens.g2, "exp-a", "POST", { cuerpo: "<script>alert(1)</script>" });
  const pendientesDespues = await (await fetch(`${base}/api/gestor/pendientes?scope=all`, { headers: { cookie: `conecta-session=${tokens.g1}` } })).json();
  check("Pendientes muestra el folio y la espera hasta la respuesta de IDC",
    pendientesAntes.pendientes.some((item) => item.kind === "mensaje" && item.folio === "FICTICIO-A" && item.label.includes("espera")) &&
    !pendientesDespues.pendientes.some((item) => item.kind === "mensaje" && item.expedienteId === "exp-a"));
  const list = await request(tokens.g1, "exp-a");
  check("Cliente y otro gestor envían; la lista respeta orden y texto plano",
    first.status === 201 && reply.status === 201 && list.status === 200 && list.body.mensajes.length === 2 &&
    list.body.mensajes[0].cuerpo === "texto ficticio\nsegunda línea" && list.body.mensajes[1].cuerpo === "<script>alert(1)</script>");
  const notifications = db.prepare("SELECT user_id, title, body FROM notifications WHERE type = 'mensaje' ORDER BY user_id").all();
  const outbox = path.join(temp, "outbox-email");
  const firstEmails = fs.readdirSync(outbox).map((name) => fs.readFileSync(path.join(outbox, name), "utf8"));
  check("Avisos y correos no contienen mensajes y van al responsable y cliente",
    notifications.length === 2 && notifications[0].user_id === "a" && notifications[1].user_id === "g1" &&
    notifications.every((item) => item.title === "Mensaje nuevo" && item.body.includes("FICTICIO-A")) &&
    firstEmails.length === 2 && !JSON.stringify([notifications, firstEmails]).includes("texto ficticio") && !JSON.stringify([notifications, firstEmails]).includes("<script>"));
  const since = await request(tokens.a, "exp-a", "GET", undefined, `?desde=${encodeURIComponent(first.body.mensaje.created_at)}`);
  check("El cursor devuelve solo lo nuevo", since.status === 200 && since.body.mensajes.length === 1 && since.body.mensajes[0].id === reply.body.mensaje.id);
  const emoji = await request(tokens.g2, "exp-a", "POST", { cuerpo: "😀".repeat(2000) });
  const tooManyEmoji = await request(tokens.g2, "exp-a", "POST", { cuerpo: "😀".repeat(2001) });
  check("El límite cuenta caracteres Unicode, no unidades UTF-16", emoji.status === 201 && tooManyEmoji.status === 400);
  const foreignGet = await request(tokens.a, "exp-b");
  const foreignPost = await request(tokens.a, "exp-b", "POST", { cuerpo: "x" });
  check("Cliente ajeno recibe 404 y no crea mensajes", foreignGet.status === 404 && foreignPost.status === 404 && Number(db.prepare("SELECT COUNT(*) AS n FROM expediente_mensajes WHERE expediente_id = 'exp-b'").get().n) === 0);
  const admin = await Promise.all(["GET", "POST", "PATCH"].map((method) => request(tokens.admin, "exp-a", method, method === "GET" ? undefined : { cuerpo: "x", action: "leer" })));
  check("Administrador recibe 403 en los tres métodos", admin.every((item) => item.status === 403));
  check("Sin sesión y con origen ajeno se rechaza", (await request(null, "exp-a")).status === 403 && (await request(tokens.a, "exp-a", "POST", { cuerpo: "x" }, "", "https://ajeno.example.invalid")).status === 403);
  const unreadBefore = db.prepare("SELECT leido_cliente_at, leido_idc_at FROM expediente_mensajes WHERE id = ?");
  check("Los mensajes nacen leídos solo por el autor", unreadBefore.get(first.body.mensaje.id).leido_idc_at === null && unreadBefore.get(reply.body.mensaje.id).leido_cliente_at === null);
  const getUnread = async (token) => {
    const response = await fetch(`${base}/api/mensajes/no-leidos`, { headers: { cookie: `conecta-session=${token}` } });
    return { status: response.status, body: await response.json() };
  };
  const beforeClient = await getUnread(tokens.a);
  const beforeManager = await getUnread(tokens.g1);
  check("El contador muestra mensajes pendientes por expediente", beforeClient.status === 200 && beforeClient.body.expedientes[0].noLeidos === 2 &&
    beforeManager.status === 200 && beforeManager.body.expedientes.find((item) => item.expedienteId === "exp-a").noLeidos === 1);
  const readClient = await request(tokens.a, "exp-a", "PATCH", { action: "leer" });
  const readManager = await request(tokens.g1, "exp-a", "PATCH", { action: "leer" });
  check("Ambos lados pueden marcar sus mensajes recibidos como leídos", readClient.status === 200 && readManager.status === 200 &&
    unreadBefore.get(first.body.mensaje.id).leido_idc_at !== null && unreadBefore.get(reply.body.mensaje.id).leido_cliente_at !== null);
  const afterClient = await getUnread(tokens.a);
  const afterManager = await getUnread(tokens.g2);
  check("El contador baja para el cliente y para todos los gestores", afterClient.body.expedientes[0].noLeidos === 0 &&
    afterManager.body.expedientes.find((item) => item.expedienteId === "exp-a").noLeidos === 0);
  const empty = await request(tokens.a, "exp-a", "POST", { cuerpo: "\r\x00  " });
  const tooLong = await request(tokens.a, "exp-a", "POST", { cuerpo: "x".repeat(2001) });
  const limit = await request(tokens.a, "exp-a", "POST", { cuerpo: "x".repeat(2000) });
  check("Vacío y 2001 caracteres dan 400; 2000 da 201", empty.status === 400 && tooLong.status === 400 && tooLong.body.error === "Máximo 2000 caracteres" && limit.status === 201);
  for (let index = 0; index < 18; index += 1) {
    if ((await request(tokens.a, "exp-a", "POST", { cuerpo: "x" })).status !== 201) throw new Error("El límite se aplicó antes de tiempo.");
  }
  const limited = await request(tokens.a, "exp-a", "POST", { cuerpo: "x" });
  const other = await request(tokens.b, "exp-b", "POST", { cuerpo: "x" });
  check("El mensaje 21 da 429 y el límite es por usuario", limited.status === 429 && limited.body.error === "Espera un momento antes de enviar otro mensaje" && other.status === 201);
  check("No se repite correo al mismo destinatario y expediente en 30 minutos", fs.readdirSync(outbox).length === 3);
  const audit = JSON.stringify(db.prepare("SELECT metadata_json FROM audit_events WHERE event_type = 'mensaje_enviado'").all());
  check("La bitácora guarda longitud sin el contenido", audit.includes("longitud") && !audit.includes("texto ficticio") && !audit.includes("<script>"));

  for (const id of ["exp-c", "exp-d", "exp-e"]) insertExpediente.run(id, `FICTICIO-${id}`, "a", now, now);
  const old = new Date(Date.now() - 48 * 3600000).toISOString();
  const recent = new Date(Date.now() - 3600000).toISOString();
  const addMessage = db.prepare(`INSERT INTO expediente_mensajes
    (id, expediente_id, autor_id, autor_rol, cuerpo, created_at, leido_cliente_at, leido_idc_at)
    VALUES (?, ?, ?, ?, 'D1 TEXTO PRIVADO FICTICIO', ?, ?, ?)`);
  addMessage.run("old-c", "exp-c", "a", "cliente", old, old, recent);
  addMessage.run("old-d", "exp-d", "a", "cliente", old, old, null);
  addMessage.run("reply-d", "exp-d", "g1", "coordinador_idc", recent, null, recent);
  addMessage.run("old-e", "exp-e", "a", "cliente", old, old, null);
  addMessage.run("recent-e", "exp-e", "a", "cliente", recent, recent, null);
  const metricsProbe = `
    import { constants } from "node:sqlite";
    import { getDatabase } from "./lib/db/sqlite.ts";
    import { getMensajesDashboardMetrics } from "./lib/admin/dashboard.ts";
    const columns = new Set();
    getDatabase().setAuthorizer((action, table, column) => {
      if (action === constants.SQLITE_READ && table === "expediente_mensajes") {
        columns.add(column);
        if (!["created_at", "autor_rol", "expediente_id"].includes(column)) return constants.SQLITE_DENY;
      }
      return constants.SQLITE_OK;
    });
    console.log(JSON.stringify({ values: getMensajesDashboardMetrics(), columns: [...columns] }));
  `;
  const metrics = JSON.parse(execFileSync(process.execPath, [path.join(root, "node_modules", "tsx", "dist", "cli.mjs"), "-e", metricsProbe], {
    cwd: root, env: { ...env, NODE_OPTIONS: "--conditions=react-server" }, encoding: "utf8",
  }));
  const totalMensajes = Number(db.prepare("SELECT COUNT(*) AS n FROM expediente_mensajes WHERE created_at >= ?").get(new Date(Date.now() - 14 * 86400000).toISOString()).n);
  check("El admin calcula pendientes por respuesta, no por lectura, y solo recibe números",
    metrics.values.total14Dias === totalMensajes && metrics.values.sinResponderMas24h === 1 &&
    Object.keys(metrics.values).sort().join() === "sinResponderMas24h,total14Dias" && Object.values(metrics.values).every(Number.isSafeInteger));
  check("El autorizador permite solo fecha, rol y clave de expediente, nunca contenido",
    metrics.columns.includes("expediente_id") && metrics.columns.includes("created_at") && metrics.columns.includes("autor_rol") &&
    metrics.columns.every((column) => ["created_at", "autor_rol", "expediente_id"].includes(column)) &&
    !JSON.stringify(metrics).includes("D1 TEXTO PRIVADO FICTICIO"));

  browser = await chromium.launch({ channel: "msedge", headless: true });
  const clienteContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await clienteContext.addCookies([{ name: "conecta-session", value: tokens.a, url: base }]);
  const clientePage = await clienteContext.newPage();
  let dialog = false;
  clientePage.on("dialog", async (event) => { dialog = true; await event.dismiss(); });
  await clientePage.goto(`${base}/portal`);
  const clientChat = clientePage.locator("#dudas");
  await clientChat.getByRole("log").getByText("<script>alert(1)</script>", { exact: true }).waitFor();
  check("El panel muestra el script como texto sin ejecutarlo", !dialog && await clientePage.locator("script").filter({ hasText: "alert(1)" }).count() === 0);
  check("Aviso fijo y acceso de menú están visibles para el cliente", await clientChat.getByText("No compartas INE, RFC, contraseñas ni datos bancarios aquí; súbelos en Documentos.").isVisible() &&
    await clientePage.getByRole("link", { name: /Mensajes/ }).isVisible());
  const nav = await clientePage.locator("aside nav a").allTextContents();
  check("Mensajes aparece inmediatamente después de Inicio", nav[0].trim() === "Inicio" && nav[1].trim().startsWith("Mensajes"));
  const routeResponses = await Promise.all([
    ["a", "/portal/mensajes"], ["g1", "/gestor/mensajes"], ["a", "/gestor/mensajes"],
    ["g1", "/portal/mensajes"], ["admin", "/portal/mensajes"], ["admin", "/gestor/mensajes"],
  ].map(async ([user, route]) => (await fetch(`${base}${route}`, { headers: { cookie: `conecta-session=${tokens[user]}` }, redirect: "manual" })).status));
  check("Las páginas de mensajes solo son accesibles a su perfil",
    routeResponses[0] === 200 && routeResponses[1] === 200 && routeResponses.slice(2).every((status) => status === 403 || (status >= 300 && status < 400)));
  await clientePage.getByRole("link", { name: /Mensajes/ }).click();
  await clientePage.waitForURL("**/portal/mensajes");
  const selector = clientePage.getByRole("combobox", { name: "Expediente", exact: true });
  await selector.selectOption("exp-a");
  await clientePage.locator("#dudas").getByRole("log").getByText("<script>alert(1)</script>", { exact: true }).waitFor();
  check("El cliente puede elegir entre sus expedientes", await selector.locator("option").count() > 2 && !(await selector.textContent()).includes("FICTICIO-B"));
  const gestorContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await gestorContext.addCookies([{ name: "conecta-session", value: tokens.g1, url: base }]);
  const gestorPage = await gestorContext.newPage();
  await gestorPage.goto(`${base}/gestor/mensajes`);
  const conversations = await gestorPage.locator("main").textContent();
  check("La lista del gestor muestra folio y espera sin texto de mensajes",
    conversations.includes("FICTICIO-A") && conversations.includes("Espera:") && !conversations.includes("<script>alert(1)</script>") && !conversations.includes("D1 TEXTO PRIVADO FICTICIO"));
  await gestorPage.goto(`${base}/gestor?expediente=exp-a`);
  const managerChat = gestorPage.locator("#dudas");
  await managerChat.getByRole("log").waitFor();
  check("El gestor tiene aviso y respuestas rápidas editables", await managerChat.getByText("No compartas INE, RFC, contraseñas ni datos bancarios aquí; súbelos en Documentos.").isVisible() &&
    await managerChat.getByLabel("Respuesta rápida").isVisible());
  const ordenRevision = await gestorPage.evaluate(() => {
    const revision = [...document.querySelectorAll("h2")].find((item) => item.textContent === "Revisión del expediente");
    const plantillas = [...document.querySelectorAll("h2")].find((item) => item.textContent === "Plantillas Word IDC");
    const chat = document.getElementById("dudas");
    return !!revision && !!plantillas && !!chat &&
      !!(revision.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING) &&
      !!(plantillas.compareDocumentPosition(chat) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  check("El chat está al final de la revisión, después del selector y las plantillas", ordenRevision);
  const pendienteB = gestorPage.locator("section").filter({ has: gestorPage.getByRole("heading", { name: "Mis pendientes" }) })
    .locator("li").filter({ hasText: "FICTICIO-B" }).filter({ hasText: "Mensajes sin responder" });
  await pendienteB.getByRole("button", { name: "Ir" }).click();
  await gestorPage.waitForFunction(() => {
    const select = [...document.querySelectorAll("label")].find((item) => item.textContent.trim().startsWith("Expediente"))?.querySelector("select");
    const rect = document.querySelector("#dudas")?.getBoundingClientRect();
    return select?.value === "exp-b" && rect && rect.top < window.innerHeight && rect.bottom > 0;
  });
  await managerChat.getByRole("log").getByText("x", { exact: true }).waitFor();
  check("Ir en pendientes selecciona el expediente y lleva a su chat",
    await gestorPage.getByRole("combobox", { name: "Expediente", exact: true }).inputValue() === "exp-b" &&
    await managerChat.getByRole("log").getByText("x", { exact: true }).isVisible());
  const notice = await request(tokens.g2, "exp-b", "POST", { cuerpo: "Aviso ficticio para probar lectura." });
  if (notice.status !== 201) throw new Error("No se pudo preparar el contador del cliente.");
  const segundoCliente = await browser.newContext();
  await segundoCliente.addInitScript(() => {
    window.__d1Visibility = "visible";
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => window.__d1Visibility });
    const interval = window.setInterval.bind(window);
    window.setInterval = (callback, delay, ...args) => interval(callback, delay === 15000 ? 150 : delay, ...args);
  });
  await segundoCliente.addCookies([{ name: "conecta-session", value: tokens.b, url: base }]);
  const segundoPage = await segundoCliente.newPage();
  await segundoPage.goto(`${base}/portal/formatos`);
  const badge = segundoPage.getByLabel("1 mensajes sin leer");
  await badge.waitFor();
  await segundoPage.getByRole("link", { name: /Mensajes/ }).click();
  await segundoPage.locator("#dudas").getByRole("log").getByText("Aviso ficticio para probar lectura.").waitFor();
  await badge.waitFor({ state: "hidden" });
  check("El contador del menú sube y desaparece al abrir el panel", true);
  const input = segundoPage.locator("#dudas").getByRole("textbox", { name: "Mensaje" });
  const sensitive = "ABC010101ABC";
  await input.fill(sensitive);
  let confirmations = 0;
  segundoPage.once("dialog", async (event) => { confirmations += 1; await event.dismiss(); });
  await segundoPage.locator("#dudas").getByRole("button", { name: "Enviar" }).click();
  const beforeConfirm = Number(db.prepare("SELECT COUNT(*) AS n FROM expediente_mensajes WHERE expediente_id = 'exp-b'").get().n);
  segundoPage.once("dialog", async (event) => { confirmations += 1; await event.accept(); });
  const sending = segundoPage.waitForResponse((response) => response.url().endsWith("/exp-b/mensajes") && response.request().method() === "POST");
  await segundoPage.locator("#dudas").getByRole("button", { name: "Enviar" }).click();
  const sentSensitive = await sending;
  check("La confirmación sensible permite cancelar o enviar", confirmations === 2 && beforeConfirm === 2 && sentSensitive.status() === 201);
  const sentBubble = segundoPage.locator("#dudas").getByRole("log").getByText(sensitive, { exact: true }).locator("..");
  await sentBubble.getByText("Enviado", { exact: true }).waitFor();
  const managerRead = await request(tokens.g1, "exp-b", "PATCH", { action: "leer" });
  await sentBubble.getByText("Leído", { exact: true }).waitFor();
  check("El polling actualiza el estado de lectura de mensajes ya mostrados", managerRead.status === 200);
  const polls = [];
  segundoPage.on("request", (item) => {
    if (item.method() === "GET" && item.url().includes("/api/expedientes/exp-b/mensajes?desde=")) polls.push(item.url());
  });
  await segundoPage.evaluate(() => { window.__d1Visibility = "hidden"; document.dispatchEvent(new Event("visibilitychange")); });
  await segundoPage.waitForTimeout(300);
  polls.length = 0;
  await segundoPage.waitForTimeout(500);
  const paused = polls.length === 0;
  const resumed = segundoPage.waitForResponse((response) => response.url().includes("/api/expedientes/exp-b/mensajes?desde="));
  await segundoPage.evaluate(() => { window.__d1Visibility = "visible"; document.dispatchEvent(new Event("visibilitychange")); });
  await resumed;
  check("El polling con cursor se pausa en pestaña oculta y se reanuda al volver", paused && polls.length > 0);
  await segundoCliente.close();
  insertUser.run("correo-invalido", "no-valido", "Cliente ficticio", "cliente", now, now);
  insertExpediente.run("exp-correo", "FICTICIO-CORREO", "correo-invalido", now, now);
  const fallidoCorreo = await request(tokens.g2, "exp-correo", "POST", { cuerpo: "D1 CONTENIDO CORREO FALLIDO" });
  for (let attempt = 0; attempt < 20 && !serverOutput.includes("No fue posible enviar el aviso de mensaje por correo."); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  check("El fallo del correo no impide guardar y se registra sin contenido",
    fallidoCorreo.status === 201 && Number(db.prepare("SELECT COUNT(*) AS n FROM expediente_mensajes WHERE expediente_id = 'exp-correo'").get().n) === 1 &&
    serverOutput.includes("No fue posible enviar el aviso de mensaje por correo.") && !serverOutput.includes("D1 CONTENIDO CORREO FALLIDO"));
  if (process.env.CAPTURAS === "1") {
    const output = process.env.CAPTURAS_DIR;
    if (!output) throw new Error("Falta CAPTURAS_DIR para las capturas D1.");
    const captureToken = crypto.randomBytes(32).toString("hex");
    insertUser.run("captura", "captura@example.invalid", "Cliente ficticio", "cliente", now, now);
    insertSession.run("session-captura", "captura", crypto.createHash("sha256").update(captureToken).digest("hex"), expires, now, now);
    insertExpediente.run("exp-captura", "IDC-FICTICIO-CHAT", "captura", now, now);
    const insertGate = db.prepare("INSERT INTO gates (id, expediente_id, gate_code, status, created_at) VALUES (?, 'exp-captura', ?, ?, ?)");
    for (let index = 0; index <= 7; index += 1) insertGate.run(crypto.randomUUID(), `G${index}`, index === 0 ? "abierto" : "bloqueado", now);
    const enviado1 = await request(captureToken, "exp-captura", "POST", { cuerpo: "¿Qué documento necesito para mi expediente?" });
    const enviado2 = await request(tokens.g1, "exp-captura", "POST", { cuerpo: "Puedes revisar la sección Documentos. Te ayudamos con cualquier duda." });
    const enviado3 = await request(captureToken, "exp-captura", "POST", { cuerpo: "Gracias. ¿Cómo preparo mi recibo de luz?" });
    if ([enviado1, enviado2, enviado3].some((item) => item.status !== 201)) throw new Error("No se pudo preparar la conversación ficticia.");
    const captureContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await captureContext.addCookies([{ name: "conecta-session", value: captureToken, url: base }]);
    const capturePage = await captureContext.newPage();
    await capturePage.goto(`${base}/portal`);
    await capturePage.locator("#dudas").getByText("Gracias. ¿Cómo preparo mi recibo de luz?").waitFor();
    await capturePage.locator("#dudas").evaluate((element) => element.scrollIntoView({ block: "start" }));
    await capturePage.screenshot({ path: path.join(output, "40-d1-chat-cliente.png") });
    await gestorPage.goto(`${base}/gestor?expediente=exp-captura`);
    await gestorPage.locator("#dudas").getByText("Gracias. ¿Cómo preparo mi recibo de luz?").waitFor();
    await gestorPage.locator("#dudas").getByLabel("Respuesta rápida").selectOption({ index: 1 });
    await gestorPage.locator("#dudas").evaluate((element) => element.scrollIntoView({ block: "start" }));
    await gestorPage.screenshot({ path: path.join(output, "41-d1-chat-gestor.png") });
    const pendingPanel = gestorPage.locator("section").filter({ has: gestorPage.getByRole("heading", { name: "Mis pendientes" }) });
    await pendingPanel.getByText(/Mensajes sin responder/).first().waitFor();
    await pendingPanel.evaluate((element) => element.scrollIntoView({ block: "start" }));
    await gestorPage.screenshot({ path: path.join(output, "42-d1-pendientes.png") });
    await capturePage.setViewportSize({ width: 390, height: 844 });
    await capturePage.locator("#dudas").getByText("No compartas INE, RFC, contraseñas ni datos bancarios aquí; súbelos en Documentos.").scrollIntoViewIfNeeded();
    await capturePage.screenshot({ path: path.join(output, "43-d1-chat-cliente-movil.png") });
    await captureContext.close();
  }
  await gestorContext.close();
  await clienteContext.close();
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la prueba aislada D1:", error);
} finally {
  db?.close();
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
  }
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
