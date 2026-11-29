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
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], { cwd: root, env, stdio: "ignore" });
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
  const gestorContext = await browser.newContext();
  await gestorContext.addCookies([{ name: "conecta-session", value: tokens.g1, url: base }]);
  const gestorPage = await gestorContext.newPage();
  await gestorPage.goto(`${base}/gestor?expediente=exp-a`);
  const managerChat = gestorPage.locator("#dudas");
  await managerChat.getByRole("log").waitFor();
  check("El gestor tiene aviso y respuestas rápidas editables", await managerChat.getByText("No compartas INE, RFC, contraseñas ni datos bancarios aquí; súbelos en Documentos.").isVisible() &&
    await managerChat.getByLabel("Respuesta rápida").isVisible());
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
