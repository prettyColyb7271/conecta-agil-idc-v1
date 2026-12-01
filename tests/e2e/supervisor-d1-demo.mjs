import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";

const root = path.resolve(process.argv[2] ?? process.cwd());
if (fs.existsSync(path.join(root, ".env.local"))) throw new Error("La prueba requiere una copia aislada sin .env.local.");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-d1-demo-"));
const port = 3219;
const base = `http://localhost:${port}`;
const probeFile = path.join(temp, "sqlite-invocado");
const preload = path.join(temp, "prohibir-sqlite.cjs");
fs.writeFileSync(preload, `
  const sqlite = require("node:sqlite");
  sqlite.DatabaseSync = new Proxy(sqlite.DatabaseSync, {
    construct() { require("node:fs").writeFileSync(process.env.D1_SQLITE_PROBE, "abierto"); throw new Error("SQLite prohibido en demo"); }
  });
  require("node:module").syncBuiltinESMExports();
`);
const env = {
  ...process.env, APP_MODE: "demo", NEXT_PUBLIC_MODO: "demo", LOCAL_DATA_DIR: path.join(temp, "datos"),
  LOCALAPPDATA: temp, EMAIL_TRANSPORT: "file", ZOHO_TRANSPORT: "file",
  RESEND_API_KEY: "", ZOHO_CLIENT_ID: "", ZOHO_CLIENT_SECRET: "", ZOHO_REFRESH_TOKEN: "",
  D1_SQLITE_PROBE: probeFile, NODE_OPTIONS: `--require="${preload.replace(/\\/g, "\\\\")}"`,
};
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

async function login(page, role) {
  await page.goto(base);
  await page.locator("select[name='perfil']").selectOption(role);
  await page.locator("form button").last().click();
  const route = role === "cliente" ? "**/portal" : role === "coordinador_idc" ? "**/gestor" : "**/admin";
  await page.waitForURL(route);
  if (role === "cliente" || role === "coordinador_idc") await page.getByRole("button", { name: /Abrir mensajes/ }).waitFor();
  else await page.getByRole("button", { name: /^Notificaciones,/ }).waitFor();
}

try {
  const sanity = spawnSync(process.execPath, ["-e", "new (require('node:sqlite').DatabaseSync)(':memory:')"], { cwd: root, env, stdio: "ignore" });
  if (sanity.status === 0 || !fs.existsSync(probeFile)) throw new Error("No se pudo verificar el bloqueo de SQLite.");
  fs.unlinkSync(probeFile);
  await new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", () => reject(new Error("Puerto de prueba 3219 no disponible.")));
    probe.listen(port, "::", () => probe.close(resolve));
  });
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });
  let ready = false;
  for (let attempt = 0; attempt < 100 && server.exitCode === null; attempt += 1) {
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!ready) throw new Error(`No inició el servidor demo aislado: ${serverOutput.slice(-4000)}`);
  const statuses = await Promise.all(["GET", "POST", "PATCH"].map(async (method) => (await fetch(`${base}/api/expedientes/exp-demo/mensajes`, {
    method, headers: { origin: base, "content-type": "application/json" }, ...(method === "GET" ? {} : { body: "{}" }),
  })).status));
  check("Las rutas de chat del servidor rechazan demo como las rutas solo-locales", statuses.every((status) => status === 404) &&
    (await fetch(`${base}/api/mensajes/no-leidos`)).status === 404 &&
    (await fetch(`${base}/api/mensajes/conversaciones?filtro=mios`)).status === 404 &&
    (await fetch(`${base}/api/auth/login`, { method: "POST" })).status === 404);

  const noExiste = await fetch(`${base}/no-existe`);
  const htmlNoExiste = await noExiste.text();
  check("E7: en demo, una dirección inexistente da 404 con la página en español", noExiste.status === 404 &&
    htmlNoExiste.includes("No encontramos esta página") && !htmlNoExiste.includes("could not be found"));

  const contactoDemo = await fetch(`${base}/api/contacto`);
  const contactoDemoJson = await contactoDemo.json();
  check("S1: /api/contacto funciona en demo con los campos vacíos", contactoDemo.status === 200 && contactoDemoJson.telefono === "" && contactoDemoJson.horario.length === 0 && contactoDemoJson.respuestaHorasHabiles === null);

  browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  const chatRequests = [];
  const notificationRequests = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => { if (new URL(request.url()).pathname.includes("/api/") && new URL(request.url()).pathname.includes("mensajes")) chatRequests.push(request.url()); });
  page.on("request", (request) => { if (new URL(request.url()).pathname === "/api/notifications") notificationRequests.push(request.url()); });
  await login(page, "cliente");
  check("Portal demo muestra plazos de ejemplo sin abrir SQLite",
    await page.getByText("Plazo configurado: 4.4 semanas (22 días hábiles)").isVisible() &&
    await page.getByText("Día 9 de 22 días hábiles").count() > 0 &&
    await page.getByText("Fecha objetivo: 04/12/2026").count() > 0 && !fs.existsSync(probeFile));
  await page.getByRole("button", { name: "Notificaciones, 2 sin leer" }).click();
  const notificationPanel = page.locator("#toolbar-notifications-dropdown");
  await notificationPanel.getByText("Documento por revisar").waitFor();
  check("La campana demo muestra avisos de ejemplo con contador ficticio",
    await notificationPanel.getByText("Ejemplo", { exact: true }).count() === 3 &&
    await notificationPanel.getByText("Mensaje nuevo", { exact: true }).isVisible());
  check("La barra demo no consulta notificaciones del servidor, muestra un solo botón de tema y ningún idioma",
    notificationRequests.length === 0 &&
    await page.locator("header button[data-tema-toggle]").count() === 1 &&
    await page.locator('header button[aria-label*="inglés" i], header button[aria-label*="english" i], header button[aria-label*="idioma" i]').count() === 0);
  await page.keyboard.press("Escape");
  const botonTema = page.locator("header button[data-tema-toggle]");
  await botonTema.click();
  check("En demo el botón de tema alterna a oscuro y vuelve a claro sin consultar SQLite",
    await page.evaluate(() => document.documentElement.getAttribute("data-tema")) === "oscuro" &&
    await botonTema.getAttribute("aria-pressed") === "true" && !fs.existsSync(probeFile));
  await botonTema.click();
  check("En demo, al pulsar otra vez, <html> queda sin data-tema (modo claro)",
    await page.evaluate(() => document.documentElement.getAttribute("data-tema")) === null && !fs.existsSync(probeFile));
  await page.getByRole("button", { name: /Abrir mensajes/ }).click();
  let chat = page.getByRole("dialog", { name: "Mensajes" });
  await chat.getByRole("log").getByText("¿Qué documento necesito para mi expediente?").waitFor();
  check("El panel muestra conversación precargada, aviso y marca Ejemplo",
    await chat.getByText("Demo: los mensajes se guardan solo en este navegador").isVisible() && await chat.getByText("Ejemplo", { exact: true }).isVisible() &&
    await chat.getByText("Puedes consultar la sección Documentos. Estamos para ayudarte.").isVisible());
  await chat.getByRole("textbox", { name: "Mensaje" }).fill("Consulta ficticia para la demostración.");
  await chat.getByRole("button", { name: "Enviar" }).click();
  await chat.getByRole("log").getByText("Consulta ficticia para la demostración.").waitFor();
  await page.getByRole("button", { name: "Cerrar Sesión" }).click();
  await login(page, "coordinador_idc");
  check("Gestor demo muestra plazo configurado sin abrir SQLite",
    await page.getByText("Plazo configurado: 4.4 semanas (22 días hábiles)").isVisible() && !fs.existsSync(probeFile));
  const buscadorDemo = page.getByRole("combobox", { name: "Buscar folio o cliente" });
  await buscadorDemo.fill("Parque");
  await page.getByRole("listbox", { name: "Resultados de búsqueda" }).getByRole("option").first().waitFor();
  check("E8: el buscador del gestor demo responde con datos ficticios sin abrir SQLite", await page.getByRole("listbox", { name: "Resultados de búsqueda" }).getByRole("option").count() === 2 && !fs.existsSync(probeFile));
  await page.goto(`${base}/gestor/expedientes?semaforo=atrasado`);
  const atrasadosDemo = await page.locator('[data-vista="tabla"] [data-folio]').count();
  check("E1: «Expedientes» funciona en demo con filtros y sin abrir SQLite", atrasadosDemo > 0 && atrasadosDemo < 7 && await page.locator('[data-vista="tabla"]').getByText("Atrasado").first().isVisible() && !fs.existsSync(probeFile));
  await page.goto(`${base}/gestor/clientes`);
  const textoClientesDemo = await page.locator("main").innerText();
  check("E1: «Clientes» funciona en demo sin correos ni teléfonos y sin abrir SQLite", await page.locator("[data-cliente]").count() > 0 && !textoClientesDemo.includes("@") && !/\d{10}/.test(textoClientesDemo) && !fs.existsSync(probeFile));
  await page.goto(`${base}/gestor/reportes?periodo=90d`);
  const retrasosDemo = await page.locator('[data-seccion="retrasos"] tbody tr').count();
  check("E2: «Reportes» funciona en demo con datos ficticios y sin abrir SQLite", await page.locator('[data-seccion="resumen"]').isVisible() && retrasosDemo === 2 && !fs.existsSync(probeFile));
  const csvDemo = await fetch(`${base}/api/gestor/reportes/csv?periodo=90d`);
  const textoCsvDemo = await csvDemo.text();
  check("E2: el CSV del demo se genera con datos ficticios, sin correos y sin abrir SQLite", csvDemo.status === 200 && textoCsvDemo.trim().split("\r\n").length === 8 && !textoCsvDemo.includes("@") && !fs.existsSync(probeFile));
  await page.goto(`${base}/gestor`);
  await page.getByText("Plazo configurado: 4.4 semanas (22 días hábiles)").waitFor();
  await page.getByRole("button", { name: "Notificaciones, 2 sin leer" }).click();
  const managerNotificationPanel = page.locator("#toolbar-notifications-dropdown");
  await managerNotificationPanel.getByText("Mensaje nuevo", { exact: true }).waitFor();
  check("La campana del Gestor demo muestra avisos ficticios marcados Ejemplo",
    await managerNotificationPanel.getByText("Ejemplo", { exact: true }).count() === 3);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Abrir mensajes/ }).click();
  chat = page.getByRole("dialog", { name: "Mensajes" });
  await chat.getByRole("button", { name: /IDC-FICTICIO-0001/ }).waitFor();
  check("El gestor demo ve de dos a tres expedientes ficticios y no ve el texto en la lista",
    await chat.getByRole("button", { name: /IDC-FICTICIO-/ }).count() >= 2 &&
    !(await chat.textContent()).includes("¿Qué documento necesito para mi expediente?"));
  await chat.getByRole("button", { name: /IDC-FICTICIO-0001/ }).click();
  await chat.getByRole("log").getByText("Consulta ficticia para la demostración.").waitFor();
  await chat.getByRole("textbox", { name: "Mensaje" }).fill("Respuesta ficticia del gestor.");
  await chat.getByRole("button", { name: "Enviar" }).click();
  await chat.getByRole("log").getByText("Respuesta ficticia del gestor.").waitFor();
  await page.reload();
  chat = page.getByRole("dialog", { name: "Mensajes" });
  await chat.getByRole("log").getByText("Consulta ficticia para la demostración.").waitFor();
  await page.getByRole("button", { name: "Cerrar Sesión" }).click();
  await login(page, "cliente");
  await page.getByRole("button", { name: /Abrir mensajes/ }).click();
  chat = page.getByRole("dialog", { name: "Mensajes" });
  await chat.getByRole("log").getByText("Respuesta ficticia del gestor.").waitFor();
  check("Cliente y gestor comparten la conversación en el mismo navegador y sobrevive a recargar", true);
  await page.getByRole("button", { name: "Cerrar Sesión" }).click();
  await login(page, "admin_seguridad");
  check("Admin demo ve campana, tema e iniciales, sin globo ni ayuda",
    await page.locator("header button").count() === 3 &&
    await page.locator('header button[aria-label="Ayuda"], header button[aria-label^="Mensajes,"]').count() === 0);
  await page.getByRole("button", { name: "Notificaciones, 3 sin leer" }).click();
  const adminNotificationPanel = page.locator("#toolbar-notifications-dropdown");
  await adminNotificationPanel.getByRole("link", { name: /solicitud de recuperación pendiente/ }).waitFor();
  check("La demo admin marca los avisos y la recuperación como Ejemplo sin SQLite",
    await adminNotificationPanel.getByText("Ejemplo", { exact: true }).count() === 4 &&
    notificationRequests.length === 0);
  await page.getByRole("button", { name: "Cerrar Sesión" }).click();
  await login(page, "cliente");
  check("El globo demo conserva el contador compartido con el botón flotante",
    (await page.getByRole("button", { name: /^Mensajes,/ }).getAttribute("aria-label"))?.match(/Mensajes, (\d+) sin leer/)?.[1] ===
    (await page.getByRole("button", { name: /^Abrir mensajes,/ }).getAttribute("aria-label"))?.match(/Abrir mensajes, (\d+) sin leer/)?.[1]);
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await login(otherPage, "cliente");
  await otherPage.getByRole("button", { name: /Abrir mensajes/ }).click();
  const otherChat = otherPage.getByRole("dialog", { name: "Mensajes" });
  check("Otro navegador solo ve el ejemplo, no mensajes del primero",
    await otherChat.getByRole("log").getByText("Consulta ficticia para la demostración.").count() === 0);
  await other.close();

  const blocked = await browser.newContext();
  await blocked.addInitScript(() => {
    for (const method of ["getItem", "setItem", "removeItem"]) {
      Storage.prototype[method] = function () { throw new DOMException("Bloqueado", "SecurityError"); };
    }
  });
  const blockedPage = await blocked.newPage();
  const blockedErrors = [];
  blockedPage.on("pageerror", (error) => blockedErrors.push(error.message));
  await login(blockedPage, "cliente");
  await blockedPage.getByRole("button", { name: /Abrir mensajes/ }).click();
  const blockedChat = blockedPage.getByRole("dialog", { name: "Mensajes" });
  await blockedChat.getByText("Almacenamiento no disponible; conversación de ejemplo en solo lectura.").waitFor();
  check("Sin almacenamiento se ve el ejemplo en solo lectura y sin errores",
    await blockedChat.getByRole("textbox", { name: "Mensaje" }).isDisabled() && blockedErrors.length === 0);
  await blocked.close();
  const quota = await browser.newContext();
  await quota.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "conecta-demo-mensajes") throw new DOMException("Sin espacio", "QuotaExceededError");
      return setItem.call(this, key, value);
    };
  });
  const quotaPage = await quota.newPage();
  await login(quotaPage, "cliente");
  await quotaPage.getByRole("button", { name: /Abrir mensajes/ }).click();
  const quotaChat = quotaPage.getByRole("dialog", { name: "Mensajes" });
  await quotaChat.getByRole("textbox", { name: "Mensaje" }).fill("Mensaje ficticio no guardado.");
  await quotaChat.getByRole("button", { name: "Enviar" }).click();
  await quotaChat.getByText("Almacenamiento no disponible; conversación de ejemplo en solo lectura.").waitFor();
  check("Si falla la escritura no aparenta guardar y pasa a solo lectura",
    await quotaChat.getByRole("log").getByText("Mensaje ficticio no guardado.").count() === 0 &&
    await quotaChat.getByRole("textbox", { name: "Mensaje" }).isDisabled());
  await quota.close();
  check("El navegador demo no llama a la API de mensajes", chatRequests.length === 0 && errors.length === 0);
  check("SQLite no se abrió y no hubo correos ni avisos reales", !fs.existsSync(probeFile) && !fs.existsSync(path.join(temp, "datos")));
  await context.close();
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la prueba aislada demo D1:", error);
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
  }
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
