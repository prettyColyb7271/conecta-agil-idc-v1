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
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-m1-tema-"));
const port = 3222;
const base = `http://localhost:${port}`;
const env = {
  ...process.env, APP_MODE: "local", NEXT_PUBLIC_MODO: "local", LOCAL_DATA_DIR: temp, MFA_REQUIRED_ROLES: "admin_seguridad",
  MFA_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"),
  EMAIL_TRANSPORT: "file", RESEND_API_KEY: "", ZOHO_TRANSPORT: "file",
  ZOHO_CLIENT_ID: "", ZOHO_CLIENT_SECRET: "", ZOHO_REFRESH_TOKEN: "", ZOHO_PORTAL_ID: "", ZOHO_PROJECT_ID: "",
};
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const capturas = process.env.CAPTURAS === "1";
const detalle = process.env.M1_DETALLE === "1";
let passed = 0;
let failed = 0;
let server;
let browser;
let database;
let serverOutput = "";
const tokens = {};

function check(label, condition) {
  if (condition) passed += 1;
  else failed += 1;
  console.log(`  ${condition ? "✅" : "❌"} ${label}`);
}

const usuarios = {
  cliente: ["cliente.demo@example.invalid", "Cliente Demo Ficticio", "cliente"],
  gestor: ["coordinador.demo@example.invalid", "Gestor IDC Demo Ficticio", "coordinador_idc"],
  admin: ["seguridad.demo@example.invalid", "Seguridad Demo Ficticio", "admin_seguridad"],
  cfe: ["cfe.demo@example.invalid", "Gestor Trámites CFE Ficticio", "gestor_tramites_cfe"],
};

const rutas = {
  cliente: ["/portal", "/portal/formatos", "/portal/mensajes", "/cuenta", "/seguridad"],
  gestor: ["/gestor", "/gestor/mensajes", "/gestor/proyectos", "/gestor/usuarios", "/cuenta", "/seguridad"],
  admin: ["/admin", "/admin/usuarios", "/admin/recuperacion", "/admin/integraciones", "/admin/configuracion", "/admin/accesos", "/admin/incidentes", "/admin/almacenamiento"],
};

// Se ejecuta dentro de la página: devuelve fondos blancos inesperados y textos con poco contraste.
function auditoriaEnPagina() {
  const lienzo = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const cache = new Map();
  const convertir = (valor) => {
    if (cache.has(valor)) return cache.get(valor);
    lienzo.clearRect(0, 0, 1, 1);
    lienzo.fillStyle = "#000";
    lienzo.fillStyle = valor;
    lienzo.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = lienzo.getImageData(0, 0, 1, 1).data;
    const resultado = { r, g, b, a: a / 255 };
    cache.set(valor, resultado);
    return resultado;
  };
  const mezclar = (arriba, abajo) => ({
    r: arriba.r * arriba.a + abajo.r * (1 - arriba.a),
    g: arriba.g * arriba.a + abajo.g * (1 - arriba.a),
    b: arriba.b * arriba.a + abajo.b * (1 - arriba.a),
    a: 1,
  });
  const fondoEfectivo = (elemento) => {
    const capas = [];
    for (let actual = elemento; actual; actual = actual.parentElement) {
      const color = convertir(getComputedStyle(actual).backgroundColor);
      if (color.a > 0) capas.push(color);
      if (color.a >= 0.99) break;
    }
    let fondo = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = capas.length - 1; i >= 0; i -= 1) fondo = mezclar(capas[i], fondo);
    return fondo;
  };
  const luminancia = ({ r, g, b }) => {
    const canal = (valor) => { const v = valor / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
  };
  const contraste = (a, b) => {
    const [alta, baja] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
    return (alta + 0.05) / (baja + 0.05);
  };
  const visible = (elemento) => {
    const estilo = getComputedStyle(elemento);
    if (estilo.visibility === "hidden" || estilo.display === "none") return false;
    const caja = elemento.getBoundingClientRect();
    return caja.width > 1 && caja.height > 1;
  };
  const atenuado = (elemento) => {
    for (let actual = elemento; actual; actual = actual.parentElement) {
      if (Number(getComputedStyle(actual).opacity) < 1 || actual.matches(":disabled, [aria-disabled='true']")) return true;
    }
    return false;
  };
  const describir = (elemento) => `${elemento.tagName.toLowerCase()}.${String(elemento.getAttribute("class") ?? "").split(/\s+/).slice(0, 4).join(".")} «${(elemento.textContent ?? "").trim().slice(0, 40)}»`;
  const blancos = [];
  const bajos = [];
  for (const elemento of document.body.querySelectorAll("*")) {
    if (elemento.closest("svg, script, style, noscript, option") || !visible(elemento)) continue;
    const estilo = getComputedStyle(elemento);
    const propio = convertir(estilo.backgroundColor);
    const respaldo = elemento.closest(".bg-white:has(> pre)") !== null;
    if (propio.a >= 0.99 && propio.r === 255 && propio.g === 255 && propio.b === 255 && !respaldo) blancos.push(describir(elemento));
    const campo = elemento.matches("input:not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea");
    const tieneTexto = campo || Array.from(elemento.childNodes).some((nodo) => nodo.nodeType === Node.TEXT_NODE && nodo.textContent.trim());
    if (!tieneTexto || atenuado(elemento)) continue;
    const fondo = fondoEfectivo(elemento);
    const texto = mezclar(convertir(estilo.color), fondo);
    const tamano = parseFloat(estilo.fontSize);
    const grande = tamano >= 24 || (tamano >= 18.66 && Number(estilo.fontWeight) >= 700);
    const razon = contraste(texto, fondo);
    if (razon < (grande ? 3 : 4.5)) bajos.push(`${razon.toFixed(2)} ${describir(elemento)}`);
  }
  return { blancos, bajos };
}

function instantaneaEnPagina() {
  return Array.from(document.body.querySelectorAll("*")).map((elemento) => {
    const estilo = getComputedStyle(elemento);
    return [elemento.tagName, estilo.backgroundColor, estilo.color, estilo.borderTopColor].join("|");
  });
}

async function nuevoContexto(rol, opciones = {}) {
  const { viewport = { width: 1366, height: 900 }, oscuro = false, almacenamiento = {}, colorScheme, bloquear = false } = opciones;
  const context = await browser.newContext({ viewport, colorScheme });
  if (rol) await context.addCookies([{ name: "conecta-session", value: tokens[rol], url: base }]);
  await context.addInitScript(({ nombre, rolSesion, tema, extras, cerrar }) => {
    if (nombre) localStorage.setItem("conecta-session", JSON.stringify({ name: nombre, role: rolSesion }));
    if (tema) localStorage.setItem("conecta-tema", tema);
    for (const [clave, valor] of Object.entries(extras)) localStorage.setItem(clave, valor);
    if (cerrar) {
      const original = { getItem: Storage.prototype.getItem, setItem: Storage.prototype.setItem };
      Storage.prototype.getItem = function (clave) { if (clave === "conecta-tema") throw new DOMException("Bloqueado", "SecurityError"); return original.getItem.call(this, clave); };
      Storage.prototype.setItem = function (clave, valor) { if (clave === "conecta-tema") throw new DOMException("Bloqueado", "SecurityError"); return original.setItem.call(this, clave, valor); };
    }
  }, { nombre: rol ? usuarios[rol][1] : null, rolSesion: rol ? usuarios[rol][2] : null, tema: oscuro ? "oscuro" : null, extras: almacenamiento, cerrar: bloquear });
  return context;
}

async function abrir(page, ruta) {
  await page.goto(`${base}${ruta}`, { waitUntil: "load" });
  await page.getByRole("banner").waitFor();
  await page.waitForTimeout(350);
}

try {
  await new Promise((resolve, reject) => {
    const sonda = net.createServer();
    sonda.once("error", () => reject(new Error(`Puerto de prueba ${port} no disponible.`)));
    sonda.listen(port, "::", () => sonda.close(resolve));
  });
  for (const script of ["db-migrate.ts", "db-seed.ts"]) execFileSync(process.execPath, [tsx, path.join(root, "scripts", script)], { cwd: root, env, stdio: "ignore" });
  database = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  database.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000");
  const ahora = new Date().toISOString();
  const expira = new Date(Date.now() + 3_600_000).toISOString();
  database.prepare("INSERT INTO users (id, email, display_name, role, status, password_hash, created_at, updated_at) VALUES ('cfe-ficticio', ?, ?, 'gestor_tramites_cfe', 'activo', 'fixture', ?, ?)")
    .run(usuarios.cfe[0], usuarios.cfe[1], ahora, ahora);
  for (const [clave, [correo]] of Object.entries(usuarios)) {
    const usuario = database.prepare("SELECT id FROM users WHERE email = ?").get(correo);
    tokens[clave] = crypto.randomBytes(32).toString("hex");
    database.prepare("INSERT INTO sessions (id, user_id, session_token_hash, expires_at, created_at, last_seen_at, mfa_recent_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(`sesion-m1-${clave}`, usuario.id, crypto.createHash("sha256").update(tokens[clave]).digest("hex"), expira, ahora, ahora, ahora);
    for (const indice of [1, 2]) {
      database.prepare("INSERT INTO notifications (id, user_id, type, priority, title, body, read_at, created_at) VALUES (?, ?, 'fixture', 'normal', ?, ?, NULL, ?)")
        .run(`aviso-m1-${clave}-${indice}`, usuario.id, `Aviso ficticio ${indice}`, "Contenido ficticio para revisar el contraste.", ahora);
    }
  }
  const adminId = database.prepare("SELECT id FROM users WHERE email = ?").get(usuarios.admin[0]).id;
  database.prepare("INSERT OR REPLACE INTO user_mfa (user_id, secret_ciphertext, secret_iv, secret_auth_tag, enabled_at, last_used_step, created_at, updated_at) VALUES (?, 'fixture', 'fixture', 'fixture', ?, NULL, ?, ?)")
    .run(adminId, ahora, ahora, ahora);
  database.prepare("INSERT INTO password_recovery_requests (id, email, status, requested_at, account_exists) VALUES ('recuperacion-m1', 'cliente.demo@example.invalid', 'pendiente', ?, 1)").run(ahora);
  const expediente = database.prepare("SELECT id, cliente_id, gestor_id FROM expedientes WHERE folio = 'IDC-DEMO-0001'").get();
  database.prepare("UPDATE expedientes SET privacy_accepted_at = ? WHERE id = ?").run(ahora, expediente.id);
  const mensaje = database.prepare("INSERT INTO expediente_mensajes (id, expediente_id, autor_id, autor_rol, cuerpo, created_at, leido_cliente_at, leido_idc_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  mensaje.run("mensaje-m1-1", expediente.id, expediente.gestor_id, "coordinador_idc", "Mensaje ficticio del gestor para el cliente.", ahora, null, ahora);
  mensaje.run("mensaje-m1-2", expediente.id, expediente.cliente_id, "cliente", "Respuesta ficticia del cliente al gestor.", ahora, ahora, null);

  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on("data", (chunk) => { serverOutput += chunk.toString(); });
  let listo = false;
  for (let intento = 0; intento < 100 && server.exitCode === null; intento += 1) {
    try { if ((await fetch(`${base}/api/health`)).ok) { listo = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!listo) throw new Error(`Servidor M1 aislado no respondió: ${serverOutput.slice(-4000)}`);
  browser = await chromium.launch({ channel: "msedge", headless: true });

  // 1. El modo claro no cambió, incluso con el sistema operativo en oscuro.
  const claro = await nuevoContexto("gestor", { colorScheme: "dark" });
  const paginaClara = await claro.newPage();
  await abrir(paginaClara, "/gestor");
  const colores = await paginaClara.evaluate(() => {
    const color = (elemento, propiedad = "backgroundColor") => elemento ? getComputedStyle(elemento)[propiedad] : null;
    const tarjeta = Array.from(document.querySelectorAll("div.rounded-xl.border-2")).find((elemento) => getComputedStyle(elemento).backgroundColor === "rgb(255, 255, 255)");
    return {
      atributo: document.documentElement.getAttribute("data-tema"),
      barra: color(document.querySelector("header")),
      avatar: color(document.querySelector('header button[aria-label^="Menú de"]')),
      pagina: Array.from(document.querySelectorAll("div")).some((elemento) => getComputedStyle(elemento).backgroundColor === "rgb(219, 232, 245)") ? "rgb(219, 232, 245)" : null,
      tarjeta: color(tarjeta),
      cabeceraPanel: color(document.querySelector("section > h2")),
      cuerpoPanel: color(document.querySelector("section > h2 + div")),
      textoPrincipal: color(document.querySelector("h1"), "color"),
    };
  });
  check("Sin tema guardado y con el sistema en oscuro, <html> no tiene data-tema", colores.atributo === null);
  check("Barra superior, iniciales, página y tarjeta conservan los colores de hoy",
    colores.barra === "rgb(13, 31, 51)" && colores.avatar === "rgb(27, 61, 102)" && colores.pagina === "rgb(219, 232, 245)" && colores.tarjeta === "rgb(255, 255, 255)");
  const seguridad = await claro.newPage();
  await abrir(seguridad, "/seguridad");
  const panel = await seguridad.evaluate(() => ({
    cabecera: getComputedStyle(document.querySelector("section > h2")).backgroundColor,
    cuerpo: getComputedStyle(document.querySelector("section > h2 + div")).backgroundColor,
  }));
  if (detalle) console.log("  colores claro:", JSON.stringify(colores), JSON.stringify(panel));
  check("El Panel conserva cabecera #5885b1 y cuerpo #b6cde3", panel.cabecera === "rgb(88, 133, 177)" && panel.cuerpo === "rgb(182, 205, 227)");
  await seguridad.close();

  // 2. Botón: uno por rol, con etiqueta y estado; sin idioma.
  const aria = { claro: "Cambiar a modo oscuro", oscuro: "Cambiar a modo claro" };
  for (const [clave, ruta] of [["cliente", "/portal"], ["gestor", "/gestor"], ["admin", "/admin"], ["cfe", "/seguridad"]]) {
    const contexto = await nuevoContexto(clave);
    const pagina = await contexto.newPage();
    await abrir(pagina, ruta);
    const boton = pagina.locator("header [data-tema-toggle]");
    const datos = await pagina.evaluate(() => {
      const toggle = document.querySelector("header [data-tema-toggle]");
      const cuenta = document.querySelector('header button[aria-label^="Menú de"]');
      const ayuda = document.querySelector('header button[aria-label="Ayuda"]');
      const campana = document.querySelector('header button[aria-label^="Notificaciones"]');
      const antes = (a, b) => Boolean(a && b && (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
      return {
        etiqueta: toggle?.getAttribute("aria-label"), presionado: toggle?.getAttribute("aria-pressed"),
        orden: antes(ayuda ?? campana, toggle) && antes(toggle, cuenta),
        idioma: Array.from(document.querySelectorAll("header button")).filter((b) => /idioma|inglés|english|language/i.test(b.getAttribute("aria-label") ?? "") || (/^(EN|ES)$/.test(b.textContent.trim()) && !b.getAttribute("aria-label")?.startsWith("Menú de"))).length,
        tamano: toggle ? [toggle.offsetWidth, toggle.offsetHeight] : null,
      };
    });
    check(`${clave}: un solo botón de tema, ${aria.claro}, aria-pressed=false, 36 px, tras ayuda/campana y antes de las iniciales`,
      await boton.count() === 1 && datos.etiqueta === aria.claro && datos.presionado === "false" && datos.orden && datos.tamano?.join("x") === "36x36");
    check(`${clave}: no existe botón de idioma (EN/ES, inglés, English)`, datos.idioma === 0);
    if (clave === "cliente") {
      // 3. Cambio, persistencia y reversibilidad.
      await pagina.waitForLoadState("networkidle");
      await pagina.waitForTimeout(800);
      const antesDelCambio = await pagina.evaluate(instantaneaEnPagina);
      await boton.click();
      check("Al pulsar, data-tema=oscuro aparece sin recargar y el botón cambia a «modo claro»",
        await pagina.evaluate(() => document.documentElement.getAttribute("data-tema")) === "oscuro" &&
        await boton.getAttribute("aria-label") === aria.oscuro && await boton.getAttribute("aria-pressed") === "true");
      await pagina.goto(`${base}/portal/formatos`, { waitUntil: "load" });
      await pagina.getByRole("banner").waitFor();
      check("Sigue en oscuro al navegar a otra página", await pagina.evaluate(() => document.documentElement.getAttribute("data-tema")) === "oscuro");
      await pagina.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { window.__temaEnDcl = document.documentElement.getAttribute("data-tema"); }));
      await pagina.reload({ waitUntil: "domcontentloaded" });
      check("Al recargar, data-tema ya está puesto en domcontentloaded, antes de hidratar",
        await pagina.evaluate(() => window.__temaEnDcl) === "oscuro" && await pagina.evaluate(() => localStorage.getItem("conecta-tema")) === "oscuro");
      await pagina.getByRole("banner").waitFor();
      await pagina.locator("header [data-tema-toggle]").click();
      await pagina.waitForTimeout(200);
      check("Al pulsar otra vez, data-tema desaparece y se guarda «claro»",
        await pagina.evaluate(() => document.documentElement.getAttribute("data-tema")) === null &&
        await pagina.evaluate(() => localStorage.getItem("conecta-tema")) === "claro");
      await pagina.goto(`${base}/portal`, { waitUntil: "load" });
      await pagina.getByRole("banner").waitFor();
      await pagina.waitForLoadState("networkidle");
      await pagina.waitForTimeout(800);
      const despues = await pagina.evaluate(instantaneaEnPagina);
      if (detalle && JSON.stringify(despues) !== JSON.stringify(antesDelCambio)) {
        const diferencias = despues.map((v, i) => [i, antesDelCambio[i], v]).filter(([, a, b]) => a !== b).slice(0, 6);
        console.log("  dif:", despues.length, antesDelCambio.length, JSON.stringify(diferencias));
      }
      check("Tras ir y volver de oscuro, los colores calculados de todo el portal son idénticos a los iniciales (el botón solo cambia de ícono)", JSON.stringify(despues) === JSON.stringify(antesDelCambio));
    }
    await contexto.close();
  }

  // 4. Almacenamiento bloqueado.
  const bloqueado = await nuevoContexto("cliente", { bloquear: true });
  const paginaBloqueada = await bloqueado.newPage();
  const erroresBloqueo = [];
  paginaBloqueada.on("pageerror", (error) => erroresBloqueo.push(error.message));
  await abrir(paginaBloqueada, "/portal");
  const antesBloqueo = await paginaBloqueada.evaluate(() => document.documentElement.getAttribute("data-tema"));
  await paginaBloqueada.locator("header [data-tema-toggle]").click();
  const contenidoBloqueo = await paginaBloqueada.getByRole("main").count() > 0 || await paginaBloqueada.locator("main").count() > 0;
  check("Con localStorage que lanza error la app carga en claro y el botón no rompe la página",
    antesBloqueo === null && erroresBloqueo.length === 0 && contenidoBloqueo && await paginaBloqueada.getByRole("banner").isVisible());
  await bloqueado.close();

  // 5. El login no se mezcla con este tema.
  const prefsLogin = { "conecta-prefs": JSON.stringify({ tema: "claro", idioma: "es" }) };
  const sinTema = await nuevoContexto(null, { almacenamiento: prefsLogin });
  const conTema = await nuevoContexto(null, { oscuro: true, almacenamiento: prefsLogin });
  const preferencias = {};
  for (const ruta of ["/", "/registro"]) {
    const a = await sinTema.newPage();
    const b = await conTema.newPage();
    await Promise.all([a.goto(`${base}${ruta}`), b.goto(`${base}${ruta}`)]);
    await Promise.all([a.waitForTimeout(500), b.waitForTimeout(500)]);
    const [instA, instB] = await Promise.all([a.evaluate(instantaneaEnPagina), b.evaluate(instantaneaEnPagina)]);
    preferencias[ruta] = await b.evaluate(() => localStorage.getItem("conecta-prefs"));
    check(`${ruta} se ve igual con el tema oscuro de la app guardado y sin guardar`, JSON.stringify(instA) === JSON.stringify(instB));
    await a.close();
    await b.close();
  }
  check("conecta-prefs del login no cambia", preferencias["/"] === JSON.stringify({ tema: "claro", idioma: "es" }) && preferencias["/registro"] === preferencias["/"]);
  await sinTema.close();
  await conTema.close();

  // 6. Pantallas en oscuro: sin blancos que deslumbren y con contraste suficiente.
  const reporte = [];
  const auditar = async (pagina, etiqueta) => {
    const { blancos, bajos } = await pagina.evaluate(auditoriaEnPagina);
    if (blancos.length || bajos.length) reporte.push({ etiqueta, blancos, bajos });
    return blancos.length === 0 && bajos.length === 0;
  };
  for (const clave of ["cliente", "gestor", "admin"]) {
    const contexto = await nuevoContexto(clave, { oscuro: true });
    const pagina = await contexto.newPage();
    for (const ruta of rutas[clave]) {
      await abrir(pagina, ruta);
      check(`Oscuro · ${clave} ${ruta}: sin fondos blancos y contraste ≥ 4.5:1 (3:1 en texto grande)`, await auditar(pagina, `${clave} ${ruta}`));
    }
    await abrir(pagina, rutas[clave][0]);
    for (const [nombre, selector] of [["campana", 'header button[aria-label^="Notificaciones"]'], ["ayuda", 'header button[aria-label="Ayuda"]'], ["iniciales", 'header button[aria-label^="Menú de"]']]) {
      if (!(await pagina.locator(selector).count())) continue;
      await pagina.locator(selector).click();
      await pagina.waitForTimeout(200);
      check(`Oscuro · ${clave}: desplegable de ${nombre} sin blancos y con contraste`, await auditar(pagina, `${clave} desplegable ${nombre}`));
      await pagina.keyboard.press("Escape");
    }
    if (clave !== "admin") {
      await pagina.getByRole("button", { name: /^Abrir mensajes/ }).click();
      await pagina.getByRole("dialog", { name: "Mensajes" }).waitFor();
      await pagina.waitForTimeout(400);
      check(`Oscuro · ${clave}: ventana del chat flotante sin blancos y con contraste`, await auditar(pagina, `${clave} chat`));
    }
    await contexto.close();
  }
  const respaldo = await nuevoContexto("cliente", { oscuro: true });
  const paginaMfa = await respaldo.newPage();
  await abrir(paginaMfa, "/seguridad");
  await paginaMfa.waitForTimeout(1200);
  await paginaMfa.getByRole("button", { name: "Iniciar vinculación" }).click();
  await paginaMfa.waitForTimeout(1500);
  await paginaMfa.locator('svg[title*="QR"], svg:has(title)').first().waitFor({ timeout: 8000 }).catch(() => {});
  const qr = await paginaMfa.evaluate(() => {
    const svg = document.querySelector('svg[title*="QR"]') ?? document.querySelector("svg title")?.parentElement;
    const fondo = svg?.querySelector("path[fill]")?.getAttribute("fill")?.toLowerCase();
    return { fondo, caja: svg?.getBoundingClientRect().width };
  });
  if (detalle) console.log("  qr:", JSON.stringify(qr), (await paginaMfa.locator("main").innerText()).slice(0, 1200).replace(/\s+/g, " "));
  check("En oscuro el QR de OneAuth sigue con fondo blanco", qr.fondo === "#ffffff" && qr.caja > 100);
  check("En oscuro la pantalla del QR no tiene otros blancos ni contrastes bajos", await auditar(paginaMfa, "cliente seguridad con QR"));
  await respaldo.close();

  // 7. Celular: sin scroll horizontal, en claro y en oscuro.
  for (const oscuro of [false, true]) {
    const contexto = await nuevoContexto("cliente", { oscuro, viewport: { width: 390, height: 844 } });
    const pagina = await contexto.newPage();
    const sinScroll = [];
    for (const ruta of ["/portal", "/portal/mensajes", "/seguridad"]) {
      await abrir(pagina, ruta);
      sinScroll.push(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.body.scrollWidth <= window.innerWidth));
    }
    await pagina.locator('header button[aria-label^="Menú de"]').click();
    sinScroll.push(await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    check(`A 390 × 844 no hay scroll horizontal en ${oscuro ? "oscuro" : "claro"}`, sinScroll.every(Boolean));
    await contexto.close();
  }

  // 7b. Fecha de la barra en celular: dos renglones, sin partir palabras y con la hora visible.
  for (const oscuro of [false, true]) {
    for (const clave of ["cliente", "gestor", "admin"]) {
      const contexto = await nuevoContexto(clave, { oscuro, viewport: { width: 390, height: 844 } });
      const pagina = await contexto.newPage();
      await abrir(pagina, { cliente: "/portal", gestor: "/gestor", admin: "/admin" }[clave]);
      const fecha = await pagina.evaluate(() => {
        const bloque = document.querySelector("header [data-fecha-corta]");
        const larga = document.querySelector("header [data-fecha-larga]");
        const renglones = Array.from(bloque?.querySelectorAll("span") ?? []);
        const dentro = (el) => { const c = el.getBoundingClientRect(); return c.width > 0 && c.left >= 0 && c.right <= window.innerWidth; };
        const sinPartir = (el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().height < parseFloat(getComputedStyle(el).lineHeight || "20") * 1.6;
        return {
          largaOculta: larga ? getComputedStyle(larga).display === "none" : false,
          cantidad: renglones.length,
          textos: renglones.map((el) => el.textContent.trim()),
          visibles: renglones.length === 2 && renglones.every(dentro),
          sinPartir: renglones.length === 2 && renglones.every(sinPartir),
          bloqueDentro: bloque ? dentro(bloque) : false,
          scrollHorizontal: document.documentElement.scrollWidth > window.innerWidth,
          geometria: Array.from(document.querySelectorAll("header, header > div, header > div > div, header [data-fecha-corta]")).map((el) => `${el.tagName}.${(el.getAttribute("class") ?? "").slice(0, 25)}:${Math.round(el.getBoundingClientRect().left)}-${Math.round(el.getBoundingClientRect().right)}`),
        };
      });
      if (detalle) console.log("  geo:", JSON.stringify({ ...fecha, geometria: undefined }), fecha.geometria.join(" | "));
      check(`390 px ${oscuro ? "oscuro" : "claro"} · ${clave}: fecha corta en dos renglones («${fecha.textos.join(" / ")}»), sin palabras partidas y con la hora visible`,
        fecha.largaOculta && fecha.cantidad === 2 && /^\d{2}\/\d{2}\/\d{4}$/.test(fecha.textos[0]) && /^\d{1,2}:\d{2} [ap]\.m\.$/.test(fecha.textos[1]) &&
        fecha.visibles && fecha.sinPartir && fecha.bloqueDentro && !fecha.scrollHorizontal);
      await contexto.close();
    }
  }
  const escritorio = await nuevoContexto("gestor");
  const paginaEscritorio = await escritorio.newPage();
  await abrir(paginaEscritorio, "/gestor");
  const largo = await paginaEscritorio.evaluate(() => ({
    corta: getComputedStyle(document.querySelector("header [data-fecha-corta]")).display,
    larga: document.querySelector("header [data-fecha-larga]").textContent,
  }));
  check("A 1366 px la fecha larga actual se conserva y la corta no se muestra", largo.corta === "none" && /^[A-Z][a-zé]+ [a-zé]+ \d{2} del \d{4} a las \d{1,2}:\d{2}/.test(largo.larga));
  await escritorio.close();

  // 8. El diseño no cambió (solo cuando hay historial git disponible).
  if (fs.existsSync(path.join(root, ".git"))) {
    try {
      const protegidos = ["app/globals.css", "components/ui.tsx", "app/page.tsx", "app/registro"];
      const diff = execFileSync("git", ["diff", "76e34ed", "--", ...protegidos], { cwd: root, encoding: "utf8" });
      check("Los archivos de diseño protegidos no cambiaron respecto de 76e34ed", diff.trim() === "");
      const prefsCambios = execFileSync("git", ["diff", "76e34ed", "--", "components/prefs.tsx"], { cwd: root, encoding: "utf8" }).split("\n").filter((linea) => /^[+-][^+-]/.test(linea));
      check("prefs.tsx solo suma la cookie de idioma y el idioma inicial del servidor (I1); el modo oscuro y el del login no cambian", prefsCambios.every((linea) => /cookie|try|catch|readPrefs|idiomaInicial|langInicial|PrefsProvider|lang:/.test(linea)));
      const auth = execFileSync("git", ["diff", "76e34ed", "-U0", "--", "components/AuthShell.tsx"], { cwd: root, encoding: "utf8" });
      const cambiosAuth = auth.split("\n").filter((linea) => /^[+-]/.test(linea) && !/^(\+\+\+|---)/.test(linea));
      check("AuthShell solo suma el montaje del pie de contacto (S1)", cambiosAuth.length > 0 && cambiosAuth.every((linea) => linea.startsWith("+") && linea.includes("PieContacto")));
      const shell = execFileSync("git", ["diff", "76e34ed", "-U0", "--", "components/AppShell.tsx"], { cwd: root, encoding: "utf8" });
      const eliminadas = shell.split("\n").filter((linea) => linea.startsWith("-") && !linea.startsWith("---"));
      const permitidas = [/<div className="px-2 py-1">/, /<div className="flex min-w-0 items-center gap-2 sm:gap-3">/, /className="h-8 w-auto" priority/, /className="h-8 w-px shrink-0 bg-white\/25"/, /<p className="break-words font-bold">/, /useTema|import preguntasFrecuentes/, /<main className="min-w-0 flex-1 space-y-3 p-4 text-\[#0d1f33\]">\{children\}<\/main>/];
      check("AppShell: las únicas líneas existentes que cambian son los ajustes móviles (< 640 px) de la barra y el montaje del pie de contacto (S1)", eliminadas.every((linea) => permitidas.some((regla) => regla.test(linea))) && eliminadas.length <= 7);
    } catch (error) {
      check(`No se pudo comparar con 76e34ed: ${String(error.message).slice(0, 80)}`, false);
    }
  } else console.log("  (sin historial git: comparación con 76e34ed omitida, no cuenta como aprobada)");

  if (capturas) {
    const salida = path.resolve(process.env.CAPTURAS_DIR ?? path.join(root, "docs", "reporte", "capturas"));
    const comparacion = path.resolve(process.env.COMPARACION_DIR ?? path.join(root, "docs", "reportes", "img"));
    fs.mkdirSync(salida, { recursive: true });
    fs.mkdirSync(comparacion, { recursive: true });
    const tomar = async (clave, ruta, archivo, { oscuro = true, viewport, antes } = {}) => {
      const contexto = await nuevoContexto(clave, { oscuro, viewport });
      const pagina = await contexto.newPage();
      await abrir(pagina, ruta);
      if (antes) await antes(pagina);
      await pagina.waitForTimeout(400);
      await pagina.screenshot({ path: archivo });
      await contexto.close();
    };
    const chat = async (pagina) => { await pagina.getByRole("button", { name: /^Abrir mensajes/ }).click(); await pagina.getByRole("dialog", { name: "Mensajes" }).getByRole("log").getByText("Mensaje ficticio del gestor para el cliente.").waitFor(); };
    const iniciales = async (pagina) => { await pagina.locator('header button[aria-label^="Menú de"]').click(); };
    await tomar("gestor", "/gestor", path.join(salida, "53-m1-gestor-oscuro.png"));
    await tomar("cliente", "/portal", path.join(salida, "54-m1-cliente-chat-oscuro.png"), { antes: chat });
    await tomar("admin", "/admin/configuracion", path.join(salida, "55-m1-admin-plazos-oscuro.png"));
    await tomar("gestor", "/gestor", path.join(salida, "56-m1-movil-gestor-oscuro.png"), { viewport: { width: 390, height: 844 }, antes: iniciales });
    await tomar("gestor", "/gestor", path.join(comparacion, "m1-claro-53-gestor.png"), { oscuro: false });
    await tomar("cliente", "/portal", path.join(comparacion, "m1-claro-54-cliente-chat.png"), { oscuro: false, antes: chat });
    await tomar("admin", "/admin/configuracion", path.join(comparacion, "m1-claro-55-admin-plazos.png"), { oscuro: false });
    await tomar("gestor", "/gestor", path.join(comparacion, "m1-claro-56-movil-gestor.png"), { oscuro: false, viewport: { width: 390, height: 844 }, antes: iniciales });
    check("Se generaron las capturas M1 53–56 en oscuro y sus pares en claro", ["53-m1-gestor-oscuro", "54-m1-cliente-chat-oscuro", "55-m1-admin-plazos-oscuro", "56-m1-movil-gestor-oscuro"].every((nombre) => fs.existsSync(path.join(salida, `${nombre}.png`))));
  }

  if (reporte.length && (detalle || failed)) {
    for (const item of reporte) {
      console.log(`  ↳ ${item.etiqueta}`);
      for (const linea of [...new Set(item.blancos)].slice(0, 12)) console.log(`      blanco: ${linea}`);
      for (const linea of [...new Set(item.bajos)].slice(0, 12)) console.log(`      contraste: ${linea}`);
    }
  }
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la suite M1:", error);
} finally {
  await browser?.close();
  database?.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise((resolve) => server.once("exit", resolve));
  }
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
