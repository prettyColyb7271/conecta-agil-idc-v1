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
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-s1s2-"));
const puertoVacio = 3225;
const puertoFicticio = 3226;
const baseVacio = `http://localhost:${puertoVacio}`;
const baseFicticio = `http://localhost:${puertoFicticio}`;
const env = {
  ...process.env, APP_MODE: "local", NEXT_PUBLIC_MODO: "local", LOCAL_DATA_DIR: temp, MFA_REQUIRED_ROLES: "admin_seguridad",
  MFA_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"),
  EMAIL_TRANSPORT: "file", RESEND_API_KEY: "", ZOHO_TRANSPORT: "file",
  ZOHO_CLIENT_ID: "", ZOHO_CLIENT_SECRET: "", ZOHO_REFRESH_TOKEN: "", ZOHO_PORTAL_ID: "", ZOHO_PROJECT_ID: "",
  E2E_CONTACTO_FICTICIO: "",
};
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
let passed = 0;
let failed = 0;
const servidores = [];
let browser;
let database;
const tokens = {};

function check(label, condition) {
  if (condition) passed += 1;
  else failed += 1;
  console.log(`  ${condition ? "✅" : "❌"} ${label}`);
}

const usuarios = {
  cliente: ["cliente.demo@example.invalid", "Cliente Demo Ficticio"],
  gestor: ["coordinador.demo@example.invalid", "Gestor IDC Demo Ficticio"],
  admin: ["seguridad.demo@example.invalid", "Seguridad Demo Ficticio"],
};
const roles = { cliente: "cliente", gestor: "coordinador_idc", admin: "admin_seguridad" };

async function levantar(port, extra) {
  await new Promise((resolve, reject) => {
    const sonda = net.createServer();
    sonda.once("error", () => reject(new Error(`Puerto de prueba ${port} no disponible.`)));
    sonda.listen(port, "::", () => sonda.close(resolve));
  });
  let salida = "";
  const servidor = spawn(process.execPath, [nextBin, "start", "-p", String(port)], { cwd: root, env: { ...env, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
  servidor.stdout.on("data", (chunk) => { salida += chunk.toString(); });
  servidor.stderr.on("data", (chunk) => { salida += chunk.toString(); });
  servidores.push(servidor);
  for (let intento = 0; intento < 100 && servidor.exitCode === null; intento += 1) {
    try { if ((await fetch(`http://localhost:${port}/api/health`)).ok) return; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Servidor S1S2 en ${port} no respondió: ${salida.slice(-3000)}`);
}

async function contexto(rol, base, { viewport = { width: 1366, height: 900 }, oscuro = false, hora } = {}) {
  const context = await browser.newContext({ viewport });
  if (rol) await context.addCookies([{ name: "conecta-session", value: tokens[rol], url: base }]);
  await context.addInitScript(({ nombre, rolSesion, tema }) => {
    if (nombre) localStorage.setItem("conecta-session", JSON.stringify({ name: nombre, role: rolSesion }));
    if (tema) localStorage.setItem("conecta-tema", tema);
  }, { nombre: rol ? usuarios[rol][1] : null, rolSesion: rol ? roles[rol] : null, tema: oscuro ? "oscuro" : null });
  if (hora) await context.addInitScript(`(() => { const fija = new Date(${JSON.stringify(hora)}).getTime(); const Original = Date; const desfase = fija - Original.now(); globalThis.Date = class extends Original { constructor(...a) { if (a.length === 0) super(Original.now() + desfase); else super(...a); } static now() { return Original.now() + desfase; } }; })();`);
  return context;
}

async function abrir(page, base, ruta) {
  const consulta = page.waitForResponse((respuesta) => respuesta.url().endsWith("/api/contacto"), { timeout: 20_000 }).catch(() => null);
  await page.goto(`${base}${ruta}`, { waitUntil: "load" });
  await consulta;
  await page.waitForTimeout(400);
}

async function abrirChatCliente(page) {
  await page.getByRole("button", { name: /^Abrir mensajes/ }).click();
  await page.getByRole("dialog", { name: "Mensajes" }).getByRole("log").waitFor();
  await page.waitForTimeout(300);
}

// Dentro de la página: relación de contraste de cada elemento con su fondo efectivo.
function contrasteEnPagina(selector) {
  const lienzo = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const leer = (valor) => { lienzo.clearRect(0, 0, 1, 1); lienzo.fillStyle = "#000"; lienzo.fillStyle = valor; lienzo.fillRect(0, 0, 1, 1); const [r, g, b, a] = lienzo.getImageData(0, 0, 1, 1).data; return { r, g, b, a: a / 255 }; };
  const mezclar = (arriba, abajo) => ({ r: arriba.r * arriba.a + abajo.r * (1 - arriba.a), g: arriba.g * arriba.a + abajo.g * (1 - arriba.a), b: arriba.b * arriba.a + abajo.b * (1 - arriba.a), a: 1 });
  const fondo = (elemento) => {
    const capas = [];
    for (let actual = elemento; actual; actual = actual.parentElement) {
      const color = leer(getComputedStyle(actual).backgroundColor);
      if (color.a > 0) capas.push(color);
      if (color.a >= 0.99) break;
    }
    let resultado = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = capas.length - 1; i >= 0; i -= 1) resultado = mezclar(capas[i], resultado);
    return resultado;
  };
  const lum = ({ r, g, b }) => { const c = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b); };
  const resultados = [];
  for (const elemento of document.querySelectorAll(selector)) {
    if (!elemento.textContent?.trim()) continue;
    const primero = Array.from(elemento.childNodes).some((nodo) => nodo.nodeType === 3 && nodo.textContent.trim());
    if (!primero) continue;
    const texto = mezclar(leer(getComputedStyle(elemento).color), fondo(elemento));
    const [alta, baja] = [lum(texto), lum(fondo(elemento))].sort((a, b) => b - a);
    resultados.push((alta + 0.05) / (baja + 0.05));
  }
  return resultados;
}

try {
  for (const script of ["db-migrate.ts", "db-seed.ts"]) execFileSync(process.execPath, [tsx, path.join(root, "scripts", script)], { cwd: root, env, stdio: "ignore" });
  database = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  database.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000");
  const ahora = new Date().toISOString();
  const expira = new Date(Date.now() + 3_600_000).toISOString();
  for (const [clave, [correo]] of Object.entries(usuarios)) {
    const usuario = database.prepare("SELECT id FROM users WHERE email = ?").get(correo);
    tokens[clave] = crypto.randomBytes(32).toString("hex");
    database.prepare("INSERT INTO sessions (id, user_id, session_token_hash, expires_at, created_at, last_seen_at, mfa_recent_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(`sesion-s1s2-${clave}`, usuario.id, crypto.createHash("sha256").update(tokens[clave]).digest("hex"), expira, ahora, ahora, ahora);
  }
  const adminId = database.prepare("SELECT id FROM users WHERE email = ?").get(usuarios.admin[0]).id;
  database.prepare("INSERT OR REPLACE INTO user_mfa (user_id, secret_ciphertext, secret_iv, secret_auth_tag, enabled_at, last_used_step, created_at, updated_at) VALUES (?, 'fixture', 'fixture', 'fixture', ?, NULL, ?, ?)")
    .run(adminId, ahora, ahora, ahora);
  const expediente = database.prepare("SELECT id, cliente_id, gestor_id FROM expedientes WHERE folio = 'IDC-DEMO-0001'").get();
  database.prepare("UPDATE expedientes SET privacy_accepted_at = ? WHERE id = ?").run(ahora, expediente.id);
  database.prepare("INSERT INTO expediente_mensajes (id, expediente_id, autor_id, autor_rol, cuerpo, created_at, leido_cliente_at, leido_idc_at) VALUES ('mensaje-s1s2-1', ?, ?, 'coordinador_idc', 'Mensaje ficticio del gestor.', ?, NULL, ?)")
    .run(expediente.id, expediente.gestor_id, ahora, ahora);
  database.prepare("INSERT OR REPLACE INTO dias_inhabiles (fecha, motivo, updated_by, updated_at) VALUES ('2026-12-02', 'Día inhábil ficticio de la prueba', NULL, ?)").run(ahora);
  database.close();
  database = null;

  await levantar(puertoVacio, {});
  await levantar(puertoFicticio, { E2E_CONTACTO_FICTICIO: "1" });
  browser = await chromium.launch({ channel: "msedge", headless: true });

  // 1. Funciones puras con fechas fijas en hora de Hermosillo.
  const casos = JSON.parse(execFileSync(process.execPath, [tsx, path.join(root, "tests", "e2e", "helpers", "contacto-casos.ts")], { cwd: root, encoding: "utf8" }).trim().split("\n").at(-1));
  check("Martes 10:00: dentro de horario", casos.martes10.dentro === true);
  check("Martes 19:00: fuera de horario y abre «mañana a las 9:00»", casos.martes19.dentro === false && casos.martes19.siguiente === "mañana a las 9:00");
  check("Viernes 19:00: abre «el lunes a las 9:00»", casos.viernes19.dentro === false && casos.viernes19.siguiente === "el lunes a las 9:00");
  check("Día inhábil a las 10:00: fuera de horario y abre «mañana a las 9:00»", casos.inhabil10.dentro === false && casos.inhabil10.siguiente === "mañana a las 9:00");
  check("Viernes 19:00 con el lunes inhábil: abre «el martes a las 9:00»", casos.lunesInhabilDesdeViernes.siguiente === "el martes a las 9:00");
  check("Sábado y madrugada: fuera de horario; madrugada abre «hoy a las 9:00»; las 18:00 ya está fuera", casos.sabado.dentro === false && casos.sabado.siguiente === "el lunes a las 9:00" && casos.madrugada.siguiente === "hoy a las 9:00" && casos.limite18.dentro === false);
  check("Datos inválidos (teléfono, correo, horas, horario) se tratan como vacíos y se avisa", casos.invalido.datos.telefono === "" && casos.invalido.datos.correo === "" && casos.invalido.datos.respuestaHorasHabiles === null && casos.invalido.datos.horario.length === 0 && casos.invalido.avisos.length === 4 && casos.invalido.hay === false);
  check("Sin datos no hay contacto y siempre se está «en horario»", casos.vacio.hay === false && casos.vacio.dentro === true);
  check("Texto de horario y enlaces tel: y wa.me", casos.texto === "Lun a vie de 9:00 a 18:00" && casos.hrefs[0] === "tel:+526620000000" && casos.hrefs[1] === "https://wa.me/526620000001" && casos.hrefs[2] === "tel:+15550000000");

  // 2. API pública.
  {
    const respuesta = await fetch(`${baseVacio}/api/contacto`);
    const cuerpo = await respuesta.json();
    check("/api/contacto sin sesión: 200, campos vacíos y Cache-Control de 60 s",
      respuesta.status === 200 && cuerpo.telefono === "" && cuerpo.whatsapp === "" && cuerpo.correo === "" && cuerpo.direccion === "" && cuerpo.horario.length === 0 && cuerpo.respuestaHorasHabiles === null && (respuesta.headers.get("cache-control") ?? "").includes("max-age=60"));
    const ficticio = await (await fetch(`${baseFicticio}/api/contacto`)).json();
    check("Con E2E_CONTACTO_FICTICIO=1 devuelve solo los datos ficticios y los días inhábiles locales", ficticio.telefono === "662 000 0000" && ficticio.correo === "contacto@ejemplo.invalid" && ficticio.respuestaHorasHabiles === 4 && ficticio.horario.length === 1 && ficticio.diasInhabiles.includes("2026-12-02"));
    const archivo = JSON.parse(fs.readFileSync(path.join(root, "content", "contacto-idc.json"), "utf8"));
    check("El archivo que se commitea está vacío", Object.values(archivo).every((valor) => valor === "" || valor === null || (Array.isArray(valor) && !valor.length)));
  }

  // 3. Con el archivo vacío, la app se ve como hoy.
  for (const [rol, ruta] of [["cliente", "/portal"], ["gestor", "/gestor"], ["admin", "/admin"], [null, "/"], [null, "/registro"], [null, "/recuperar"]]) {
    const ctx = await contexto(rol, baseVacio);
    const page = await ctx.newPage();
    await abrir(page, baseVacio, ruta);
    check(`Archivo vacío, ${ruta}${rol ? ` (${rol})` : ""}: no existe PieContacto`, await page.locator("[data-pie-contacto]").count() === 0);
    await ctx.close();
  }
  {
    const ctx = await contexto("cliente", baseVacio);
    const page = await ctx.newPage();
    await abrir(page, baseVacio, "/portal");
    await page.getByRole("button", { name: "Ayuda", exact: true }).click();
    const ayuda = await page.locator("#toolbar-help-dropdown").innerText();
    check("Archivo vacío: Ayuda solo tiene «Preguntas frecuentes» y «Escríbenos»", await page.locator("[data-contacto-ayuda]").count() === 0 && ayuda.replace(/\s+/g, " ").trim() === "Preguntas frecuentes Escríbenos");
    await page.keyboard.press("Escape");
    await abrirChatCliente(page);
    check("Archivo vacío: el chat del cliente no muestra líneas de horario ni de respuesta", await page.locator("[data-aviso-respuesta]").count() === 0);
    await ctx.close();
  }

  // 4. Con datos ficticios: pie, Ayuda y login.
  for (const [rol, ruta] of [["cliente", "/portal"], ["gestor", "/gestor"]]) {
    const ctx = await contexto(rol, baseFicticio);
    const page = await ctx.newPage();
    await abrir(page, baseFicticio, ruta);
    const pie = page.locator('[data-pie-contacto="app"]');
    check(`${ruta}: el pie muestra «Contacto IDC», el teléfono con tel:, el correo con mailto: y el horario`,
      (await pie.getByText("Contacto IDC").count()) === 1 &&
      (await pie.locator('a[href="tel:+526620000000"]').count()) === 1 &&
      (await pie.locator('a[href="mailto:contacto@ejemplo.invalid"]').count()) === 1 &&
      (await pie.innerText()).includes("Lun a vie de 9:00 a 18:00 (hora de Hermosillo)"));
    const wa = pie.locator('a[href^="https://wa.me/"]');
    check(`${ruta}: WhatsApp abre en otra pestaña con rel="noopener noreferrer"`, (await wa.getAttribute("target")) === "_blank" && (await wa.getAttribute("rel")) === "noopener noreferrer");
    check(`${ruta}: el pie incluye «Aviso de privacidad»`, (await pie.getByRole("link", { name: "Aviso de privacidad" }).getAttribute("href")) === "/privacidad");
    await page.getByRole("button", { name: "Ayuda", exact: true }).click();
    const ayuda = page.locator("#toolbar-help-dropdown");
    check(`${ruta}: Ayuda incluye «Contacto» debajo de «Escríbenos»`, await ayuda.locator("[data-contacto-ayuda]").getByText("Contacto", { exact: true }).count() === 1 && (await ayuda.innerText()).indexOf("Escríbenos") < (await ayuda.innerText()).indexOf("Contacto"));
    await ctx.close();
  }
  {
    const ctx = await contexto("admin", baseFicticio);
    const page = await ctx.newPage();
    await abrir(page, baseFicticio, "/admin");
    check("/admin (barra con AppShell): también muestra el pie con datos", await page.locator('[data-pie-contacto="app"]').count() === 1);
    await ctx.close();
  }
  for (const ruta of ["/", "/registro", "/recuperar"]) {
    const ctx = await contexto(null, baseFicticio);
    const page = await ctx.newPage();
    await abrir(page, baseFicticio, ruta);
    const pie = page.locator('footer [data-pie-contacto="auth"]');
    check(`${ruta}: el footer muestra teléfono y correo junto al aviso de privacidad`, (await pie.locator('a[href="tel:+526620000000"]').count()) === 1 && (await pie.locator('a[href^="mailto:"]').count()) === 1 && (await page.locator("footer").getByRole("link", { name: "Aviso de privacidad" }).count()) === 1);
    await ctx.close();
  }

  // 5. S2: tiempo de respuesta y fuera de horario (solo cliente).
  {
    const dentro = await contexto("cliente", baseFicticio, { hora: "2026-12-01T10:00:00-07:00" });
    const page = await dentro.newPage();
    await abrir(page, baseFicticio, "/portal");
    await abrirChatCliente(page);
    const aviso = page.locator("[data-aviso-respuesta]");
    check("Cliente, martes 10:00: «Te respondemos en menos de 4 horas hábiles» y sin aviso de fuera de horario", (await aviso.innerText()).includes("Te respondemos en menos de 4 horas hábiles") && !(await aviso.innerText()).includes("fuera de horario"));
    await dentro.close();

    const fuera = await contexto("cliente", baseFicticio, { hora: "2026-12-01T19:00:00-07:00" });
    const paginaFuera = await fuera.newPage();
    await abrir(paginaFuera, baseFicticio, "/portal");
    await abrirChatCliente(paginaFuera);
    const textoFuera = await paginaFuera.locator("[data-aviso-respuesta]").innerText();
    check("Cliente, martes 19:00 con el miércoles inhábil: «Estamos fuera de horario. Te responderemos el jueves a las 9:00. Tu mensaje se guarda y le llega a tu Gestor IDC.»", textoFuera.replace(/\s+/g, " ").includes("Estamos fuera de horario. Te responderemos el jueves a las 9:00. Tu mensaje se guarda y le llega a tu Gestor IDC."));
    if (!textoFuera.replace(/\s+/g, " ").includes("Te responderemos el jueves a las 9:00. Tu mensaje")) console.log("    texto real:", JSON.stringify(textoFuera));
    const caja = paginaFuera.getByRole("dialog", { name: "Mensajes" }).getByRole("textbox", { name: "Mensaje" });
    await caja.fill("Mensaje ficticio fuera de horario");
    check("Fuera de horario el cliente puede escribir y enviar (no se bloquea)", await caja.isEnabled() && await paginaFuera.getByRole("dialog", { name: "Mensajes" }).getByRole("button", { name: "Enviar" }).isEnabled());
    await fuera.close();

    const inhabil = await contexto("cliente", baseFicticio, { hora: "2026-12-02T10:00:00-07:00" });
    const paginaInhabil = await inhabil.newPage();
    await abrir(paginaInhabil, baseFicticio, "/portal");
    await abrirChatCliente(paginaInhabil);
    const textoInhabil = await paginaInhabil.locator("[data-aviso-respuesta]").innerText();
    check("Cliente, día inhábil de la tabla a las 10:00: fuera de horario y abre «mañana a las 9:00»", textoInhabil.includes("Estamos fuera de horario. Te responderemos mañana a las 9:00."));
    await inhabil.close();

    const pagina = await contexto("cliente", baseFicticio, { hora: "2026-12-01T19:00:00-07:00" });
    const mensajes = await pagina.newPage();
    await abrir(mensajes, baseFicticio, "/portal/mensajes");
    await mensajes.getByRole("log").waitFor();
    check("/portal/mensajes del cliente muestra la respuesta y el aviso", (await mensajes.locator("[data-aviso-respuesta]").innerText()).includes("menos de 4 horas hábiles") && (await mensajes.locator("[data-aviso-respuesta]").innerText()).includes("fuera de horario"));
    await pagina.close();

    const gestor = await contexto("gestor", baseFicticio, { hora: "2026-12-01T19:00:00-07:00" });
    const paginaGestor = await gestor.newPage();
    await abrir(paginaGestor, baseFicticio, "/gestor/mensajes");
    await paginaGestor.waitForTimeout(800);
    check("El gestor no ve el tiempo de respuesta ni el aviso de horario", await paginaGestor.locator("[data-aviso-respuesta]").count() === 0 && !(await paginaGestor.locator("body").innerText()).includes("Te respondemos en menos de"));
    await gestor.close();
  }

  // 6. Modo oscuro (M1): contraste y sin fondos blancos.
  {
    const ctx = await contexto("cliente", baseFicticio, { oscuro: true, hora: "2026-12-01T19:00:00-07:00" });
    const page = await ctx.newPage();
    await abrir(page, baseFicticio, "/portal");
    const razonesPie = await page.evaluate(contrasteEnPagina, '[data-pie-contacto="app"], [data-pie-contacto="app"] *');
    check("Modo oscuro: el pie cumple contraste ≥ 4.5:1", razonesPie.length >= 4 && razonesPie.every((razon) => razon >= 4.5));
    await page.getByRole("button", { name: "Ayuda", exact: true }).click();
    const razonesAyuda = await page.evaluate(contrasteEnPagina, "[data-contacto-ayuda], [data-contacto-ayuda] *");
    check("Modo oscuro: «Contacto» en Ayuda cumple contraste ≥ 4.5:1", razonesAyuda.length >= 3 && razonesAyuda.every((razon) => razon >= 4.5));
    await page.keyboard.press("Escape");
    await abrirChatCliente(page);
    const razonesAviso = await page.evaluate(contrasteEnPagina, "[data-aviso-respuesta], [data-aviso-respuesta] *");
    check("Modo oscuro: el aviso del chat cumple contraste ≥ 4.5:1", razonesAviso.length >= 2 && razonesAviso.every((razon) => razon >= 4.5));
    const blancos = await page.evaluate(() => Array.from(document.querySelectorAll('[data-pie-contacto], [data-aviso-respuesta], [data-aviso-respuesta] *')).filter((el) => getComputedStyle(el).backgroundColor === "rgb(255, 255, 255)").length);
    check("Modo oscuro: el pie y el aviso no tienen fondos blancos", blancos === 0);
    await ctx.close();
  }

  // 7. Celular sin scroll horizontal.
  for (const [rol, ruta] of [["cliente", "/portal"], ["gestor", "/gestor"], [null, "/"]]) {
    const ctx = await contexto(rol, baseFicticio, { viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await abrir(page, baseFicticio, ruta);
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`A 390 × 844, ${ruta}${rol ? ` (${rol})` : ""} con contacto no tiene scroll horizontal`, desborde <= 0);
    await ctx.close();
  }

  // 8. Diseño intacto.
  const disenio = execFileSync("git", ["diff", "c01d6eb", "--", "app/globals.css", "components/ui.tsx"], { cwd: root, encoding: "utf8" });
  check("git diff c01d6eb de globals.css y ui.tsx está vacío", disenio.trim() === "");
  const auth = execFileSync("git", ["diff", "c01d6eb", "-U0", "--", "components/AuthShell.tsx"], { cwd: root, encoding: "utf8" });
  const cambios = auth.split("\n").filter((linea) => /^[+-]/.test(linea) && !/^(\+\+\+|---)/.test(linea));
  check("En AuthShell solo se monta el pie de contacto", cambios.length > 0 && cambios.every((linea) => linea.startsWith("+") && linea.includes("PieContacto")));

  if (process.env.CAPTURAS === "1") {
    const salida = path.resolve(process.env.CAPTURAS_DIR ?? path.join(root, "docs", "reporte", "capturas"));
    fs.mkdirSync(salida, { recursive: true });
    let ctx = await contexto("cliente", baseFicticio, { hora: "2026-12-01T10:00:00-07:00" });
    let page = await ctx.newPage();
    await abrir(page, baseFicticio, "/portal");
    await page.screenshot({ path: path.join(salida, "59-s1-portal-pie-contacto.png"), fullPage: true });
    await ctx.close();
    ctx = await contexto("cliente", baseFicticio, { hora: "2026-12-01T19:00:00-07:00" });
    page = await ctx.newPage();
    await abrir(page, baseFicticio, "/portal");
    await abrirChatCliente(page);
    await page.screenshot({ path: path.join(salida, "60-s2-chat-fuera-de-horario.png") });
    await ctx.close();
    check("Se generaron las capturas S1/S2 59 y 60", ["59-s1-portal-pie-contacto", "60-s2-chat-fuera-de-horario"].every((n) => fs.existsSync(path.join(salida, `${n}.png`))));
  }
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la suite S1S2:", error);
} finally {
  await browser?.close();
  database?.close();
  for (const servidor of servidores) {
    if (servidor.exitCode === null) {
      servidor.kill();
      await new Promise((resolve) => servidor.once("exit", resolve));
    }
  }
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
