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
async function requestConversaciones(user, filtro, q = "") {
  const params = new URLSearchParams({ filtro, q });
  const response = await fetch(`${base}/api/mensajes/conversaciones?${params}`, {
    headers: user ? { cookie: `conecta-session=${user}` } : {},
  });
  return { status: response.status, body: await response.json() };
}
async function hasConversationGutters(dialog) {
  return dialog.evaluate((windowElement) => {
    const windowBounds = windowElement.getBoundingClientRect();
    const bubble = windowElement.querySelector('[role="log"] > div > div');
    const textarea = windowElement.querySelector("textarea");
    if (!bubble || !textarea) return false;
    return [bubble, textarea].every((element) => {
      const bounds = element.getBoundingClientRect();
      return bounds.left - windowBounds.left >= 10 && windowBounds.right - bounds.right >= 10;
    });
  });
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
  for (const [id, role] of [["a", "cliente"], ["b", "cliente"], ["solo", "cliente"], ["g1", "coordinador_idc"], ["g2", "coordinador_idc"], ["cfe", "gestor_tramites_cfe"], ["admin", "admin_seguridad"]]) {
    insertUser.run(id, `${id}@example.invalid`, `Usuario ${id}`, role, now, now);
    tokens[id] = crypto.randomBytes(32).toString("hex");
    const hash = crypto.createHash("sha256").update(tokens[id]).digest("hex");
    insertSession.run(`session-${id}`, id, hash, expires, now, now);
  }
  db.prepare(`INSERT INTO user_mfa (user_id, secret_ciphertext, secret_iv, secret_auth_tag, enabled_at, last_used_step, created_at, updated_at)
    VALUES ('admin', 'fixture-ciphertext', 'fixture-iv', 'fixture-tag', ?, NULL, ?, ?)`).run(now, now, now);
  const insertExpediente = db.prepare("INSERT INTO expedientes (id, folio, tramite, nivel_tension, habilitado, cliente_id, gestor_id, created_at, updated_at) VALUES (?, ?, 'interconexion_fv_mt', 'MT', 1, ?, 'g1', ?, ?)");
  insertExpediente.run("exp-a", "FICTICIO-A", "a", now, now);
  insertExpediente.run("exp-b", "FICTICIO-B", "b", now, now);
  insertExpediente.run("exp-solo", "FICTICIO-SOLO", "solo", now, now);
  insertExpediente.run("exp-vacio", "FICTICIO-SIN-MENSAJES", "a", now, now);
  db.prepare("UPDATE expedientes SET gestor_id = 'g2' WHERE id = 'exp-b'").run();
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });
  let ready = false;
  for (let attempt = 0; attempt < 100 && server.exitCode === null; attempt += 1) {
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!ready) throw new Error(`No inició el servidor aislado de D1.\n${serverOutput}`);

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
  const myConversations = await requestConversaciones(tokens.g1, "mios");
  const allConversations = await requestConversaciones(tokens.g1, "todos");
  const byName = await requestConversaciones(tokens.g1, "todos", "Usuario b");
  const byFolio = await requestConversaciones(tokens.g1, "todos", "FICTICIO-B");
  const searchAll = await requestConversaciones(tokens.g1, "todos", "FICTICIO-SIN-MENSAJES");
  const quoteSearch = await requestConversaciones(tokens.g1, "todos", "'");
  const wildcardSearch = await requestConversaciones(tokens.g1, "todos", "%");
  const clientConversations = await requestConversaciones(tokens.a, "mios");
  const adminConversations = await requestConversaciones(tokens.admin, "todos");
  const cfeConversations = await requestConversaciones(tokens.cfe, "todos");
  check("La API de conversaciones limita el rol y usa consultas SQL parametrizadas",
    myConversations.status === 200 && allConversations.status === 200 &&
    byName.status === 200 && byName.body.conversaciones.some((item) => item.id === "exp-b") &&
    byFolio.status === 200 && byFolio.body.conversaciones.some((item) => item.id === "exp-b") &&
    searchAll.status === 200 && searchAll.body.conversaciones.some((item) => item.id === "exp-vacio") &&
    quoteSearch.status === 200 && wildcardSearch.status === 200 &&
    clientConversations.status === 403 && adminConversations.status === 403 && cfeConversations.status === 403);
  check("Mis clientes incluye asignados sin mensajes y Todos lista los demás sin cuerpos",
    myConversations.body.conversaciones.some((item) => item.id === "exp-vacio" && item.ultimo_at === null && item.asignado_a_mi) &&
    allConversations.body.conversaciones.some((item) => item.id === "exp-b" && !item.asignado_a_mi) &&
    !JSON.stringify(allConversations.body).includes("<script>alert(1)</script>"));
  check("No se repite correo al mismo destinatario y expediente en 30 minutos", fs.readdirSync(outbox).length === 3);
  const audit = JSON.stringify(db.prepare("SELECT metadata_json FROM audit_events WHERE event_type = 'mensaje_enviado'").all());
  check("La bitácora guarda longitud sin el contenido", audit.includes("longitud") && !audit.includes("texto ficticio") && !audit.includes("<script>"));

  for (const id of ["exp-c", "exp-d", "exp-e"]) insertExpediente.run(id, `FICTICIO-${id}`, "a", now, now);
  const old = new Date(Date.now() - 48 * 3600000).toISOString();
  const older = new Date(Date.now() - 72 * 3600000).toISOString();
  const recent = new Date(Date.now() - 3600000).toISOString();
  const addMessage = db.prepare(`INSERT INTO expediente_mensajes
    (id, expediente_id, autor_id, autor_rol, cuerpo, created_at, leido_cliente_at, leido_idc_at)
    VALUES (?, ?, ?, ?, 'D1 TEXTO PRIVADO FICTICIO', ?, ?, ?)`);
  addMessage.run("old-c", "exp-c", "a", "cliente", older, older, recent);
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
  const clienteContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await clienteContext.addCookies([{ name: "conecta-session", value: tokens.a, url: base }]);
  const clientePage = await clienteContext.newPage();
  await clientePage.bringToFront();
  const unreadPolls = [];
  clientePage.on("request", (item) => {
    if (item.method() === "GET" && new URL(item.url()).pathname === "/api/mensajes/no-leidos") unreadPolls.push(item.url());
  });
  let dialog = false;
  clientePage.on("dialog", async (event) => { dialog = true; await event.dismiss(); });
  const initialUnread = clientePage.waitForResponse((response) => new URL(response.url()).pathname === "/api/mensajes/no-leidos");
  await clientePage.goto(`${base}/portal`);
  await initialUnread;
  await clientePage.getByRole("button", { name: /Abrir mensajes, \d+ sin leer/ }).waitFor();
  await clientePage.waitForTimeout(100);
  const clientButton = clientePage.getByRole("button", { name: /Abrir mensajes, \d+ sin leer/ });
  check("El inicio del cliente ya no tiene el panel Dudas; menú y botón comparten un solo polling",
    await clientePage.locator("#dudas").count() === 0 && unreadPolls.length === 1 && await clientButton.isVisible());
  check("El menú y el botón flotante están visibles para el cliente",
    await clientePage.getByRole("link", { name: /Mensajes/ }).isVisible());
  const nav = await clientePage.locator("aside nav a").allTextContents();
  check("Mensajes aparece inmediatamente después de Inicio", nav[0].trim() === "Inicio" && nav[1].trim().startsWith("Mensajes"));
  await clientButton.click();
  let clientDialog = clientePage.getByRole("dialog", { name: "Mensajes" });
  await clientDialog.getByRole("button", { name: /FICTICIO-A/ }).waitFor();
  check("El cliente con varios expedientes ve solo los suyos y no entra directo",
    await clientDialog.getByRole("button", { name: /FICTICIO-SIN-MENSAJES/ }).count() === 1 &&
    await clientDialog.getByRole("button", { name: /FICTICIO-B/ }).count() === 0);
  await clientePage.waitForFunction(() => {
    const dialog = document.querySelector('[role="dialog"][aria-label="Mensajes"]');
    return !!dialog?.contains(document.activeElement) && document.activeElement?.tagName === "BUTTON";
  });
  check("Al abrir la lista del cliente el foco va a un expediente",
    await clientePage.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"][aria-label="Mensajes"]');
      return !!dialog?.contains(document.activeElement) && document.activeElement?.tagName === "BUTTON";
    }));
  await clientePage.keyboard.press("Escape");
  await clientePage.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.startsWith("Abrir mensajes,") ?? false);
  check("Escape cierra y devuelve el foco al botón flotante",
    await clientDialog.isHidden() && await clientePage.evaluate(() => document.activeElement?.getAttribute("aria-label")?.startsWith("Abrir mensajes,") ?? false));
  await clientButton.click();
  clientDialog = clientePage.getByRole("dialog", { name: "Mensajes" });
  await clientDialog.getByRole("button", { name: "Cerrar mensajes" }).click();
  await clientePage.waitForFunction(() => document.activeElement?.getAttribute("aria-label")?.startsWith("Abrir mensajes,") ?? false);
  check("La × cierra la ventana y devuelve el foco al botón",
    await clientDialog.isHidden() && await clientePage.evaluate(() => document.activeElement?.getAttribute("aria-label")?.startsWith("Abrir mensajes,") ?? false));
  await clientButton.click();
  await clientButton.click();
  check("El botón flotante también cierra la ventana con foco restaurado",
    await clientDialog.isHidden() && await clientePage.evaluate(() => document.activeElement?.getAttribute("aria-label")?.startsWith("Abrir mensajes,") ?? false));
  await clientButton.click();
  clientDialog = clientePage.getByRole("dialog", { name: "Mensajes" });
  await clientDialog.getByRole("button", { name: /FICTICIO-A/ }).click();
  await clientDialog.getByRole("log").getByText("<script>alert(1)</script>", { exact: true }).waitFor();
  const clientConversationHasGutters = await hasConversationGutters(clientDialog);
  check("El historial conserva altura en la ventana flotante",
    await clientDialog.getByRole("log").evaluate((element) => element.getBoundingClientRect().height >= 80));
  check("La conversación del flotante muestra script como texto y la advertencia",
    !dialog && await clientePage.locator("script").filter({ hasText: "alert(1)" }).count() === 0 &&
    await clientDialog.getByText("No compartas INE, RFC, contraseñas ni datos bancarios aquí; súbelos en Documentos.").isVisible() &&
    await clientDialog.getByText("Tu Gestor IDC: Usuario g1").isVisible());
  const faq = clientDialog.locator("details[data-faq-section]");
  const faqStartsClosed = await faq.count() === 1 && !(await faq.evaluate((item) => item.open));
  await faq.getByText("Preguntas frecuentes", { exact: true }).click();
  const faqQuestions = faq.locator("[data-faq-question]");
  const allQuestionsHaveFoldedAnswers = await faqQuestions.count() === 6 &&
    await faqQuestions.evaluateAll((items) => items.every((item) =>
      !item.open && Boolean(item.querySelector("summary")) && Boolean(item.querySelector("p"))));
  await faqQuestions.first().locator("summary").click();
  check("Las seis preguntas frecuentes empiezan plegadas y cada respuesta se puede desplegar",
    faqStartsClosed && allQuestionsHaveFoldedAnswers && await faqQuestions.first().locator("p").isVisible());
  await clientePage.getByRole("link", { name: /Formatos CFE/ }).click();
  await clientePage.waitForURL("**/portal/formatos");
  check("El chat conserva apertura y expediente al cambiar de pantalla", await clientDialog.isVisible() &&
    await clientDialog.getByRole("log").getByText("<script>alert(1)</script>", { exact: true }).isVisible());
  await clientePage.getByRole("link", { name: /Mensajes/ }).click();
  await clientePage.waitForURL("**/portal/mensajes");
  check("El botón flotante se oculta en la vista completa del cliente",
    await clientePage.getByRole("button", { name: /Abrir mensajes/ }).count() === 0);
  const routeResponses = await Promise.all([
    ["a", "/portal/mensajes"], ["g1", "/gestor/mensajes"], ["a", "/gestor/mensajes"],
    ["g1", "/portal/mensajes"], ["admin", "/portal/mensajes"], ["admin", "/gestor/mensajes"],
  ].map(async ([user, route]) => (await fetch(`${base}${route}`, { headers: { cookie: `conecta-session=${tokens[user]}` }, redirect: "manual" })).status));
  check("Las páginas de mensajes solo son accesibles a su perfil",
    routeResponses[0] === 200 && routeResponses[1] === 200 && routeResponses.slice(2).every((status) => status === 403 || (status >= 300 && status < 400)));
  const publicPage = await browser.newPage();
  await publicPage.goto(base);
  const loginButtonCount = await publicPage.getByRole("button", { name: /Abrir mensajes/ }).count();
  await publicPage.goto(`${base}/privacidad`);
  check("Login y aviso de privacidad no muestran el botón flotante",
    loginButtonCount === 0 && await publicPage.getByRole("button", { name: /Abrir mensajes/ }).count() === 0);
  await publicPage.close();
  const adminContext = await browser.newContext();
  await adminContext.addCookies([{ name: "conecta-session", value: tokens.admin, url: base }]);
  const adminPage = await adminContext.newPage();
  await adminPage.goto(`${base}/admin`);
  check("El administrador de seguridad no ve el botón flotante",
    await adminPage.getByRole("button", { name: /Abrir mensajes/ }).count() === 0);
  await adminContext.close();
  const cfeContext = await browser.newContext();
  await cfeContext.addCookies([{ name: "conecta-session", value: tokens.cfe, url: base }]);
  const cfePage = await cfeContext.newPage();
  await cfePage.goto(`${base}/seguridad`);
  check("El rol histórico Gestor CFE (IDC) no ve el botón flotante",
    await cfePage.getByRole("button", { name: /Abrir mensajes/ }).count() === 0);
  await cfeContext.close();
  const selector = clientePage.getByRole("combobox", { name: "Expediente", exact: true });
  await selector.selectOption("exp-a");
  await clientePage.locator("#dudas").getByRole("log").getByText("<script>alert(1)</script>", { exact: true }).waitFor();
  check("El cliente puede elegir entre sus expedientes", await selector.locator("option").count() > 2 && !(await selector.textContent()).includes("FICTICIO-B"));

  for (let index = 0; index < 20; index += 1) {
    if ((await request(tokens.solo, "exp-solo", "POST", { cuerpo: `mensaje ficticio ${index + 1}` })).status !== 201) {
      throw new Error("No se pudieron preparar los veinte mensajes ficticios del cliente individual.");
    }
  }
  const soloContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await soloContext.addCookies([{ name: "conecta-session", value: tokens.solo, url: base }]);
  const soloPage = await soloContext.newPage();
  await soloPage.goto(`${base}/portal`);
  const soloButton = soloPage.getByRole("button", { name: /Abrir mensajes, \d+ sin leer/ });
  await soloButton.waitFor();
  await soloButton.click();
  const soloDialog = soloPage.getByRole("dialog", { name: "Mensajes" });
  await soloDialog.getByRole("log").getByText("mensaje ficticio 20").waitFor();
  const soloBefore = Number(db.prepare("SELECT COUNT(*) AS n FROM expediente_mensajes WHERE expediente_id = 'exp-solo' AND autor_id = 'solo'").get().n);
  await soloDialog.getByRole("textbox", { name: "Mensaje" }).fill("mensaje número veintiuno");
  await soloDialog.getByRole("button", { name: "Enviar" }).click();
  await soloDialog.getByRole("alert").getByText("Espera un momento antes de enviar otro mensaje").waitFor();
  check("Con un expediente el cliente entra directo y el mensaje 21 desde la ventana da 429",
    await soloDialog.getByText("Tu Gestor IDC: Usuario g1").isVisible() && soloBefore === 20 &&
    Number(db.prepare("SELECT COUNT(*) AS n FROM expediente_mensajes WHERE expediente_id = 'exp-solo' AND autor_id = 'solo'").get().n) === 20);
  await soloContext.close();

  const gestorContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await gestorContext.addCookies([{ name: "conecta-session", value: tokens.g1, url: base }]);
  const gestorPage = await gestorContext.newPage();
  const managerUnreadPolls = [];
  gestorPage.on("request", (item) => {
    if (item.method() === "GET" && new URL(item.url()).pathname === "/api/mensajes/no-leidos") managerUnreadPolls.push(item.url());
  });
  await gestorPage.addInitScript(() => {
    const intervals = window.setInterval.bind(window);
    window.__contadorIntervals = 0;
    window.setInterval = (callback, delay, ...args) => {
      if (delay === 15000) window.__contadorIntervals += 1;
      return intervals(callback, delay, ...args);
    };
  });
  await gestorPage.goto(`${base}/gestor/mensajes`);
  check("El botón flotante se oculta en la vista completa del Gestor IDC",
    await gestorPage.getByRole("button", { name: /Abrir mensajes/ }).count() === 0);
  const conversations = await gestorPage.locator("main").textContent();
  check("La lista del gestor muestra folio y espera sin texto de mensajes",
    conversations.includes("FICTICIO-A") && conversations.includes("Espera:") && !conversations.includes("<script>alert(1)</script>") && !conversations.includes("D1 TEXTO PRIVADO FICTICIO"));
  await gestorPage.goto(`${base}/gestor`);
  const managerButton = gestorPage.getByRole("button", { name: /Abrir mensajes, \d+ sin leer/ });
  await managerButton.waitFor();
  const managerPageRequests = [];
  gestorPage.on("request", (item) => {
    if (item.method() === "GET" && item.url().includes("/api/mensajes/conversaciones")) managerPageRequests.push(item.url());
  });
  await managerButton.click();
  let managerChat = gestorPage.getByRole("dialog", { name: "Mensajes" });
  const managerSearch = managerChat.getByRole("searchbox", { name: "Buscar por cliente o folio" });
  await managerSearch.waitFor();
  await managerChat.getByRole("button", { name: /FICTICIO-SIN-MENSAJES/ }).waitFor();
  check("Mis clientes del Gestor incluye un expediente asignado sin mensajes", true);
  await managerChat.getByRole("button", { name: "Todos", exact: true }).click();
  await managerChat.getByRole("button", { name: /FICTICIO-B/ }).waitFor();
  check("Todos incluye expedientes de otro responsable con la nota correspondiente",
    (await managerChat.getByRole("button", { name: /FICTICIO-B/ }).textContent()).includes("otro responsable"));
  await managerSearch.fill("Usuario b");
  await managerChat.getByRole("button", { name: /FICTICIO-B/ }).waitFor();
  await gestorPage.waitForFunction(() => {
    const dialog = document.querySelector('[role="dialog"][aria-label="Mensajes"]');
    return !!dialog && ![...dialog.querySelectorAll("button")].some((button) => button.textContent?.includes("FICTICIO-A"));
  });
  check("La búsqueda del Gestor filtra por nombre y no muestra cuerpos",
    await managerChat.getByRole("button").filter({ hasText: "FICTICIO-A" }).count() === 0 &&
    !(await managerChat.textContent()).includes("<script>alert(1)</script>"));
  await managerSearch.fill("FICTICIO-B");
  await managerChat.getByRole("button", { name: /FICTICIO-B/ }).waitFor();
  check("La búsqueda del Gestor filtra por folio", await managerChat.getByRole("button").filter({ hasText: "FICTICIO-B" }).count() === 1);
  await managerSearch.fill("");
  await managerChat.getByRole("button", { name: "Mis clientes", exact: true }).click();
  await managerChat.getByRole("button", { name: /FICTICIO-exp-e/ }).waitFor();
  const orderedRows = await managerChat.locator("button").allTextContents();
  check("La lista ordena primero por mayor tiempo de espera",
    orderedRows.findIndex((text) => text.includes("FICTICIO-exp-c")) < orderedRows.findIndex((text) => text.includes("FICTICIO-exp-e")));
  check("La ventana y el menú comparten un solo polling de contador",
    await gestorPage.evaluate(() => window.__contadorIntervals === 1) && managerPageRequests.length > 1);
  await managerChat.getByRole("button", { name: /FICTICIO-A/ }).click();
  await managerChat.getByRole("log").getByText("<script>alert(1)</script>", { exact: true }).waitFor();
  const managerConversationHasGutters = await hasConversationGutters(managerChat);
  check("El gestor tiene respuesta rápida, enlace Ver expediente y aviso fijo",
    await managerChat.getByText("No compartas INE, RFC, contraseñas ni datos bancarios aquí; súbelos en Documentos.").isVisible() &&
    await managerChat.getByLabel("Respuesta rápida").isVisible() && await managerChat.getByRole("link", { name: "Ver expediente" }).isVisible());
  check("La burbuja y el campo conservan 10 px de margen en ambos perfiles",
    clientConversationHasGutters && managerConversationHasGutters);
  await managerChat.getByLabel("Respuesta rápida").selectOption({ index: 1 });
  check("La respuesta rápida inserta texto sin enviarlo",
    (await managerChat.getByRole("textbox", { name: "Mensaje" }).inputValue()).length > 0 &&
    Number(db.prepare("SELECT COUNT(*) AS n FROM expediente_mensajes WHERE expediente_id = 'exp-a' AND autor_id = 'g1'").get().n) === 0);
  await managerChat.getByRole("textbox", { name: "Mensaje" }).fill("<script>alert(2)</script>");
  const floatingSend = gestorPage.waitForResponse((response) => response.url().endsWith("/exp-a/mensajes") && response.request().method() === "POST");
  await managerChat.getByRole("button", { name: "Enviar" }).click();
  const floatingSent = await floatingSend;
  await managerChat.getByRole("log").getByText("<script>alert(2)</script>", { exact: true }).waitFor();
  check("El envío flotante conserva el texto plano y el otro lado lo recibe", floatingSent.status() === 201);
  await gestorPage.getByRole("link", { name: /Proyectos/ }).click();
  await gestorPage.waitForURL("**/gestor/proyectos");
  check("La conversación elegida persiste al cambiar de pantalla",
    await managerChat.isVisible() && await managerChat.getByRole("log").getByText("<script>alert(2)</script>", { exact: true }).isVisible());
  await gestorPage.goto(`${base}/gestor?expediente=exp-a`);
  managerChat = gestorPage.getByRole("dialog", { name: "Mensajes" });
  await managerChat.getByRole("log").getByText("<script>alert(2)</script>", { exact: true }).waitFor();
  check("El parámetro expediente abre la ventana y la revisión ya no tiene el panel Dudas",
    await gestorPage.locator("#dudas").count() === 0 && await gestorPage.locator("main").getByText("Dudas del cliente", { exact: true }).count() === 0);
  const ordenRevision = await gestorPage.evaluate(() => {
    const revision = [...document.querySelectorAll("h2")].find((item) => item.textContent === "Revisión del expediente");
    const plantillas = [...document.querySelectorAll("h2")].find((item) => item.textContent === "Plantillas Word IDC");
    return !!revision && !!plantillas && !document.getElementById("dudas");
  });
  check("La revisión del Gestor ya no conserva el panel Dudas", ordenRevision);
  const pendienteB = gestorPage.locator("section").filter({ has: gestorPage.getByRole("heading", { name: "Mis pendientes" }) })
    .locator("li").filter({ hasText: "FICTICIO-B" }).filter({ hasText: "Mensajes sin responder" });
  await pendienteB.getByRole("button", { name: "Ir" }).click();
  await gestorPage.waitForFunction(() => {
    const select = [...document.querySelectorAll("label")].find((item) => item.textContent.trim().startsWith("Expediente"))?.querySelector("select");
    const dialog = document.querySelector('[role="dialog"][aria-label="Mensajes"]');
    return select?.value === "exp-b" && dialog && !dialog.hasAttribute("hidden");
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
  const unreadButton = segundoPage.getByRole("button", { name: "Abrir mensajes, 1 sin leer" });
  await badge.waitFor();
  await unreadButton.waitFor();
  await unreadButton.click();
  const floatingClientChat = segundoPage.getByRole("dialog", { name: "Mensajes" });
  await floatingClientChat.getByRole("log").getByText("Aviso ficticio para probar lectura.").waitFor();
  await segundoPage.getByRole("button", { name: "Abrir mensajes, 0 sin leer" }).waitFor();
  await badge.waitFor({ state: "hidden" });
  check("El contador del botón y del menú baja al leer la conversación flotante", true);
  await segundoPage.getByRole("link", { name: /Mensajes/ }).click();
  await segundoPage.locator("#dudas").getByRole("log").getByText("Aviso ficticio para probar lectura.").waitFor();
  check("La vista completa del cliente mantiene la conversación del D1",
    await segundoPage.getByRole("button", { name: /Abrir mensajes/ }).count() === 0);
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
    if (!output) throw new Error("Falta CAPTURAS_DIR para las capturas D1b.");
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
    await capturePage.getByRole("button", { name: /Abrir mensajes/ }).click();
    const captureClientChat = capturePage.getByRole("dialog", { name: "Mensajes" });
    await captureClientChat.getByRole("log").getByText("Gracias. ¿Cómo preparo mi recibo de luz?").waitFor();
    await capturePage.waitForFunction(() => {
      const dialog = document.querySelector('[role="dialog"][aria-label="Mensajes"]');
      return !!dialog && dialog.getAnimations().every((animation) => animation.playState === "finished");
    });
    await capturePage.screenshot({ path: path.join(output, "40-d1-chat-cliente.png") });
    const captureGestorContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await captureGestorContext.addCookies([{ name: "conecta-session", value: tokens.g1, url: base }]);
    const captureGestorPage = await captureGestorContext.newPage();
    await captureGestorPage.goto(`${base}/gestor`);
    await captureGestorPage.getByRole("button", { name: /Abrir mensajes/ }).click();
    const captureManagerList = captureGestorPage.getByRole("dialog", { name: "Mensajes" });
    await captureManagerList.getByRole("searchbox", { name: "Buscar por cliente o folio" }).waitFor();
    await captureManagerList.getByRole("button", { name: /FICTICIO-A/ }).waitFor();
    await captureGestorPage.waitForFunction(() => {
      const dialog = document.querySelector('[role="dialog"][aria-label="Mensajes"]');
      return !!dialog && dialog.getAnimations().every((animation) => animation.playState === "finished");
    });
    await captureGestorPage.screenshot({ path: path.join(output, "41-d1-chat-gestor.png") });
    const captureSearch = captureManagerList.getByRole("searchbox", { name: "Buscar por cliente o folio" });
    await captureSearch.fill("IDC-FICTICIO-CHAT");
    await captureManagerList.getByRole("button", { name: /IDC-FICTICIO-CHAT/ }).click();
    await captureManagerList.getByRole("log").getByText("Gracias. ¿Cómo preparo mi recibo de luz?").waitFor();
    await captureManagerList.getByLabel("Respuesta rápida").selectOption({ index: 1 });
    await captureGestorPage.screenshot({ path: path.join(output, "42-d1-pendientes.png") });
    await capturePage.setViewportSize({ width: 390, height: 844 });
    const mobileSize = await captureClientChat.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return {
        width: Math.round(bounds.width), height: Math.round(bounds.height), scrollWidth: document.documentElement.scrollWidth,
        innerHeight: window.innerHeight, clientHeight: document.documentElement.clientHeight,
        visualHeight: window.visualViewport?.height, computedHeight: getComputedStyle(element).height,
        maxHeight: getComputedStyle(element).maxHeight, position: getComputedStyle(element).position,
        inset: getComputedStyle(element).inset, className: element.className,
        mobileMedia: matchMedia("(max-width: 639px)").matches,
      };
    });
    if (mobileSize.width !== 390 || mobileSize.height !== 844 || mobileSize.scrollWidth > 390) {
      throw new Error(`La ventana móvil no ocupa la pantalla sin scroll horizontal: ${JSON.stringify(mobileSize)}`);
    }
    if (!await hasConversationGutters(captureClientChat)) {
      throw new Error("La burbuja y el campo del chat móvil deben conservar margen interior.");
    }
    await capturePage.screenshot({ path: path.join(output, "43-d1-chat-cliente-movil.png") });
    await captureManagerList.getByRole("button", { name: "Cerrar mensajes" }).click();
    const unreadForCapture = await request(captureToken, "exp-captura", "POST", { cuerpo: "Mensaje ficticio para el contador." });
    if (unreadForCapture.status !== 201) throw new Error("No se pudo preparar el contador ficticio de la captura 44.");
    await captureGestorPage.goto(`${base}/gestor/proyectos`);
    await captureGestorPage.evaluate(() => window.dispatchEvent(new Event("conecta-mensajes-actualizados")));
    const closedButton = captureGestorPage.getByRole("button", { name: /Abrir mensajes, \d+ sin leer/ });
    await closedButton.waitFor();
    await captureGestorPage.screenshot({ path: path.join(output, "44-d1b-boton-contador.png") });
    await captureContext.close();
    await captureGestorContext.close();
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
