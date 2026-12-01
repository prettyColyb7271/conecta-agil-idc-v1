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
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-e1e8-"));
const puerto = 3227;
const base = `http://localhost:${puerto}`;
const env = {
  ...process.env, APP_MODE: "local", NEXT_PUBLIC_MODO: "local", LOCAL_DATA_DIR: temp, MFA_REQUIRED_ROLES: "admin_seguridad",
  MFA_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"),
  EMAIL_TRANSPORT: "file", RESEND_API_KEY: "", ZOHO_TRANSPORT: "file",
  ZOHO_CLIENT_ID: "", ZOHO_CLIENT_SECRET: "", ZOHO_REFRESH_TOKEN: "", ZOHO_PORTAL_ID: "", ZOHO_PROJECT_ID: "",
};
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
let passed = 0;
let failed = 0;
let servidor;
let browser;
let database;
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
  gestor2: ["gestor2.e1e8@example.invalid", "Gestora Dos Ficticia", "coordinador_idc"],
  gestor3: ["gestor3.e1e8@example.invalid", "Gestor Tres Ficticio", "coordinador_idc"],
};
const telefonoFicticio = "6621112233";

async function levantar() {
  await new Promise((resolve, reject) => {
    const sonda = net.createServer();
    sonda.once("error", () => reject(new Error(`Puerto de prueba ${puerto} no disponible.`)));
    sonda.listen(puerto, "::", () => sonda.close(resolve));
  });
  let salida = "";
  servidor = spawn(process.execPath, [nextBin, "start", "-p", String(puerto)], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  servidor.stdout.on("data", (chunk) => { salida += chunk.toString(); });
  servidor.stderr.on("data", (chunk) => { salida += chunk.toString(); });
  for (let intento = 0; intento < 100 && servidor.exitCode === null; intento += 1) {
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Servidor E1E8 no respondió: ${salida.slice(-3000)}`);
}

async function api(rol, metodo, ruta, cuerpo) {
  const headers = { cookie: `conecta-session=${tokens[rol]}` };
  if (cuerpo !== undefined) { headers.origin = base; headers["content-type"] = "application/json"; }
  const respuesta = await fetch(`${base}${ruta}`, { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), redirect: "manual" });
  const texto = await respuesta.text();
  let json = null;
  try { json = JSON.parse(texto); } catch {}
  return { status: respuesta.status, texto, json, ubicacion: respuesta.headers.get("location") };
}

async function contexto(rol, { viewport = { width: 1366, height: 900 }, oscuro = false } = {}) {
  const context = await browser.newContext({ viewport });
  if (rol) await context.addCookies([{ name: "conecta-session", value: tokens[rol], url: base }]);
  await context.addInitScript(({ nombre, rolSesion, tema }) => {
    if (nombre) localStorage.setItem("conecta-session", JSON.stringify({ name: nombre, role: rolSesion }));
    if (tema) localStorage.setItem("conecta-tema", tema);
  }, { nombre: rol ? usuarios[rol][1] : null, rolSesion: rol ? usuarios[rol][2] : null, tema: oscuro ? "oscuro" : null });
  return context;
}

async function abrir(page, ruta) {
  await page.goto(`${base}${ruta}`, { waitUntil: "load" });
  await page.waitForTimeout(500);
}

const folios = async (page, vista = "tabla") => page.locator(`[data-vista="${vista}"] [data-folio]`).evaluateAll((nodos) => nodos.map((nodo) => nodo.getAttribute("data-folio")));

// Dentro de la página: relaciones de contraste y fondos blancos dentro de los selectores indicados.
function auditoria(selector) {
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
  const visible = (elemento) => { const estilo = getComputedStyle(elemento); const caja = elemento.getBoundingClientRect(); return estilo.display !== "none" && estilo.visibility !== "hidden" && caja.width > 1 && caja.height > 1; };
  const blancos = [];
  const bajos = [];
  let revisados = 0;
  for (const elemento of document.querySelectorAll(selector)) {
    if (elemento.closest("svg, option") || !visible(elemento)) continue;
    const propio = leer(getComputedStyle(elemento).backgroundColor);
    if (propio.a >= 0.99 && propio.r === 255 && propio.g === 255 && propio.b === 255) blancos.push(`${elemento.tagName}.${String(elemento.className).slice(0, 40)}`);
    const campo = elemento.matches("input, select, textarea");
    const conTexto = campo || Array.from(elemento.childNodes).some((nodo) => nodo.nodeType === 3 && nodo.textContent.trim());
    if (!conTexto) continue;
    revisados += 1;
    const detras = fondo(elemento);
    const texto = mezclar(leer(getComputedStyle(elemento).color), detras);
    const [alta, baja] = [lum(texto), lum(detras)].sort((a, b) => b - a);
    const razon = (alta + 0.05) / (baja + 0.05);
    const tamano = parseFloat(getComputedStyle(elemento).fontSize);
    const grande = tamano >= 24 || (tamano >= 18.66 && Number(getComputedStyle(elemento).fontWeight) >= 700);
    if (razon < (grande ? 3 : 4.5)) bajos.push(`${razon.toFixed(2)} ${elemento.tagName} «${(elemento.textContent ?? "").trim().slice(0, 30)}»`);
  }
  return { blancos, bajos, revisados };
}

try {
  for (const script of ["db-migrate.ts", "db-seed.ts"]) execFileSync(process.execPath, [tsx, path.join(root, "scripts", script)], { cwd: root, env, stdio: "ignore" });
  database = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  database.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000");
  const ahora = new Date().toISOString();
  const expira = new Date(Date.now() + 3_600_000).toISOString();
  const ids = {};
  for (const [clave, [correo, nombre, rol]] of Object.entries(usuarios)) {
    let usuario = database.prepare("SELECT id FROM users WHERE email = ?").get(correo);
    if (!usuario) {
      const id = `usuario-e1e8-${clave}`;
      database.prepare("INSERT INTO users (id, email, display_name, role, status, password_hash, email_verified_at, created_at, updated_at, must_change_password) VALUES (?, ?, ?, ?, 'activo', 'fixture', ?, ?, ?, 0)")
        .run(id, correo, nombre, rol, ahora, ahora, ahora);
      usuario = { id };
    }
    ids[clave] = usuario.id;
    tokens[clave] = crypto.randomBytes(32).toString("hex");
    database.prepare("INSERT INTO sessions (id, user_id, session_token_hash, expires_at, created_at, last_seen_at, mfa_recent_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(`sesion-e1e8-${clave}`, usuario.id, crypto.createHash("sha256").update(tokens[clave]).digest("hex"), expira, ahora, ahora, ahora);
  }
  const adminId = ids.admin;
  database.prepare("INSERT OR REPLACE INTO user_mfa (user_id, secret_ciphertext, secret_iv, secret_auth_tag, enabled_at, last_used_step, created_at, updated_at) VALUES (?, 'fixture', 'fixture', 'fixture', ?, NULL, ?, ?)")
    .run(adminId, ahora, ahora, ahora);
  database.prepare("UPDATE users SET telefono_contacto = ? WHERE id = ?").run(telefonoFicticio, ids.cliente);
  const clientes = {};
  for (const [clave, nombre] of [["ferreteria", "Ferretería Ficticia Norte"], ["panaderia", "Panificadora Ficticia Sur"], ["taller", "Taller Ficticio Centro"], ["lacteos", "Lácteos Ficticios Oeste"]]) {
    clientes[clave] = `cliente-e1e8-${clave}`;
    database.prepare("INSERT INTO users (id, email, display_name, role, status, password_hash, email_verified_at, created_at, updated_at, must_change_password, telefono_contacto) VALUES (?, ?, ?, 'cliente', 'activo', 'fixture', ?, ?, ?, 0, ?)")
      .run(clientes[clave], `${clave}.e1e8@example.invalid`, nombre, ahora, ahora, ahora, telefonoFicticio);
  }
  database.close();
  database = null;

  await levantar();
  browser = await chromium.launch({ channel: "msedge", headless: true });

  // Los expedientes se crean con la API real del gestor.
  const crear = async (cliente, responsable) => {
    const alta = await api("gestor", "POST", "/api/expedientes", { clienteId: cliente, habilitado: true, responsableId: responsable });
    return alta.json?.expediente?.id;
  };
  database = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  database.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000");
  const semilla = database.prepare("SELECT id, folio, gestor_id FROM expedientes WHERE folio = 'IDC-DEMO-0001'").get();
  const exp = {
    semilla: semilla.id,
    A: await crear(clientes.ferreteria, ids.gestor),
    B: await crear(clientes.panaderia, ids.gestor2),
    C: await crear(clientes.taller, ids.gestor3),
    D: await crear(clientes.lacteos, ids.gestor2),
    E: await crear(clientes.ferreteria, ids.gestor),
  };
  check("Los 5 expedientes ficticios se crearon por la API del gestor", Object.values(exp).every(Boolean) && new Set(Object.values(exp)).size === 6);
  check("El expediente semilla pertenece al gestor demo", semilla.gestor_id === ids.gestor);
  const folioDe = (id) => database.prepare("SELECT folio FROM expedientes WHERE id = ?").get(id).folio;
  const F = Object.fromEntries(Object.entries(exp).map(([clave, id]) => [clave, folioDe(id)]));
  const hace = (dias) => new Date(Date.now() - dias * 86_400_000).toISOString();
  const validar = (id) => database.prepare("UPDATE expediente_requirements SET status = 'validado_idc' WHERE expediente_id = ?").run(id);
  const plazo = (id, gate, inicio, dias) => database.prepare("UPDATE gates SET inicio_at = ?, plazo_dias_habiles = ? WHERE expediente_id = ? AND gate_code = ?").run(inicio, dias, id, gate);
  // Atrasados: A y C. En riesgo (requisitos por completar): B y E. En tiempo: semilla y D (Gate 2).
  plazo(exp.A, "G0", hace(40), 1);
  plazo(exp.C, "G0", hace(40), 1);
  database.prepare("UPDATE expedientes SET nivel_tension = 'BT' WHERE id = ?").run(exp.C);
  validar(exp.semilla);
  plazo(exp.semilla, "G0", ahora, 22);
  validar(exp.D);
  database.prepare("UPDATE gates SET status = 'cerrado', closed_at = ? WHERE expediente_id = ? AND gate_code = 'G0'").run(hace(2), exp.D);
  database.prepare("UPDATE gates SET status = 'abierto', inicio_at = ?, plazo_dias_habiles = 22 WHERE expediente_id = ? AND gate_code = 'G1'").run(ahora, exp.D);
  const esperados = (...claves) => claves.map((clave) => F[clave]).sort().join("|");
  const igual = (lista, ...claves) => [...lista].sort().join("|") === esperados(...claves);

  // 1. Permisos.
  for (const rol of ["cliente", "admin"]) {
    for (const ruta of ["/gestor/expedientes", "/gestor/clientes"]) {
      const respuesta = await api(rol, "GET", ruta);
      check(`${rol} no puede abrir ${ruta}`, respuesta.status === 403 || (respuesta.status >= 300 && respuesta.status < 400 && !respuesta.ubicacion?.includes(ruta)) || (respuesta.status === 404));
    }
    const busqueda = await api(rol, "GET", "/api/gestor/buscar?q=IDC");
    check(`${rol} recibe 403 en /api/gestor/buscar`, busqueda.status === 403);
  }
  const sinSesion = await fetch(`${base}/api/gestor/buscar?q=IDC`);
  check("Sin sesión, /api/gestor/buscar no entrega datos", sinSesion.status === 401 || sinSesion.status === 403);

  // 2. Lista de expedientes.
  let ctx = await contexto("gestor");
  let page = await ctx.newPage();
  await abrir(page, "/gestor/expedientes");
  const todosFolios = await folios(page);
  check("La lista muestra los 6 expedientes", igual(todosFolios, "semilla", "A", "B", "C", "D", "E"));
  check("Los atrasados salen primero", igual(todosFolios.slice(0, 2), "A", "C"));
  const contador = await page.locator("[data-contadores]").innerText();
  check("El resumen cuenta 6 expedientes, 2 atrasados y 2 con riesgo", /6 expedientes · 2 atrasados · 2 con riesgo/.test(contador));
  const filaA = await page.locator(`[data-vista="tabla"] [data-folio="${F.A}"]`).innerText();
  check("La fila de un atrasado muestra Gate, «Día N de M» y semáforo", /Gate 1/.test(filaA) && /Día \d+ de 1\b/.test(filaA) && /Atrasado/.test(filaA));
  const filaB = await page.locator(`[data-vista="tabla"] [data-folio="${F.B}"]`).innerText();
  check("Un expediente con requisitos pendientes aparece «Con riesgo»", /Con riesgo/.test(filaB));
  const filaD = await page.locator(`[data-vista="tabla"] [data-folio="${F.D}"]`).innerText();
  check("Un expediente en Gate 2 al corriente aparece «En tiempo»", /Gate 2/.test(filaD) && /En tiempo/.test(filaD) && /Día \d+ de 22/.test(filaD));

  const filtrar = async (consulta) => {
    await abrir(page, `/gestor/expedientes${consulta}`);
    return folios(page);
  };
  check("Filtro Gate 2 deja solo ese expediente", igual(await filtrar("?gate=2"), "D"));
  check("Filtro Atrasado deja los 2 atrasados", igual(await filtrar("?semaforo=atrasado"), "A", "C"));
  check("Filtro Con riesgo deja los 2 con riesgo", igual(await filtrar("?semaforo=riesgo"), "B", "E"));
  check("Filtro En tiempo deja la semilla y el de Gate 2", igual(await filtrar("?semaforo=entiempo"), "semilla", "D"));
  check("Filtro por responsable deja los de esa persona", igual(await filtrar(`?responsable=${ids.gestor2}`), "B", "D"));
  check("«Mis expedientes» deja solo los del gestor", igual(await filtrar("?responsable=mis"), "semilla", "A", "E"));
  check("Filtro BT deja solo el BT", igual(await filtrar("?tension=BT"), "C"));
  check("Filtro por nombre de cliente", igual(await filtrar("?q=Ferreter"), "A", "E"));
  check("Filtro por folio", igual(await filtrar(`?q=${encodeURIComponent(F.D)}`), "D"));
  check("Filtros combinados se acumulan", igual(await filtrar(`?semaforo=riesgo&responsable=${ids.gestor2}`), "B"));
  await page.reload({ waitUntil: "load" });
  check("Los filtros sobreviven a recargar la página", igual(await folios(page), "B") && (await page.locator('select[name="semaforo"]').inputValue()) === "riesgo");
  await abrir(page, "/gestor/expedientes?semaforo=atrasado&gate=9");
  check("Un Gate inválido se ignora sin romper la página", igual(await folios(page), "A", "C"));
  await abrir(page, "/gestor/expedientes?tension=BT&semaforo=riesgo");
  check("Sin coincidencias aparece «No hay expedientes con estos filtros»", (await page.getByText("No hay expedientes con estos filtros").count()) === 1);
  await page.getByRole("link", { name: "Quitar filtros" }).first().click();
  await page.waitForURL(`${base}/gestor/expedientes`);
  check("«Quitar filtros» regresa a la lista completa y limpia los campos", (await folios(page)).length === 6 && (await page.locator('select[name="tension"]').inputValue()) === "");
  await page.locator('select[name="semaforo"]').selectOption("atrasado");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await page.waitForURL(/semaforo=atrasado/);
  await page.waitForLoadState("load");
  await page.waitForTimeout(500);
  const tras = await folios(page);
  if (!igual(tras, "A", "C")) console.log("      url:", page.url(), "filas:", tras.join(","));
  check("El botón «Filtrar» aplica el filtro mediante la URL", igual(tras, "A", "C"));

  // 3. La lista coincide con la revisión.
  await abrir(page, "/gestor/expedientes");
  await page.locator(`[data-vista="tabla"] [data-folio="${F.A}"] a`).click();
  await page.waitForURL(new RegExp(`/gestor\\?expediente=${exp.A}`));
  await page.waitForTimeout(1500);
  const revision = await page.locator("body").innerText();
  check("El enlace abre la revisión del expediente correcto", revision.includes(F.A));
  check("«Día N de M» de la lista coincide con la revisión", /Día \d+ de 1 · vence/.test(revision) && new RegExp(`Día ${filaA.match(/Día (\d+) de 1\b/)?.[1]} de 1 · vence`).test(revision));
  await ctx.close();

  // 4. Mis expedientes de otra persona.
  ctx = await contexto("gestor2");
  page = await ctx.newPage();
  await abrir(page, "/gestor/expedientes?responsable=mis");
  check("«Mis expedientes» de otra persona deja solo los suyos", igual(await folios(page), "B", "D"));
  await ctx.close();

  // 5. Clientes.
  ctx = await contexto("gestor");
  page = await ctx.newPage();
  await abrir(page, "/gestor/clientes");
  const textoClientes = await page.locator("main").innerText();
  const htmlClientes = await (await api("gestor", "GET", "/gestor/clientes")).texto;
  check("Clientes muestra a los 5 clientes", ["Ferretería Ficticia Norte", "Panificadora Ficticia Sur", "Taller Ficticio Centro", "Lácteos Ficticios Oeste", "Cliente Demo Ficticio"].every((nombre) => textoClientes.includes(nombre)));
  check("Clientes agrupa los 2 expedientes de un cliente", (await page.locator('[data-cliente="Ferretería Ficticia Norte"] a').count()) === 2);
  check("Clientes no muestra correos ni teléfonos en pantalla", !textoClientes.includes("@") && !/\d{10}/.test(textoClientes));
  check("Clientes no envía correos ni teléfonos en el HTML", !htmlClientes.includes("example.invalid") && !htmlClientes.includes(telefonoFicticio));
  await abrir(page, "/gestor/clientes?q=taller");
  check("Clientes filtra por nombre", (await page.locator("[data-cliente]").count()) === 1);
  await ctx.close();

  // 6. Buscador.
  ctx = await contexto("gestor");
  page = await ctx.newPage();
  await abrir(page, "/gestor");
  const buscador = page.getByRole("combobox", { name: "Buscar folio o cliente" });
  check("El buscador aparece en la barra del gestor en computadora", await buscador.isVisible());
  const respuestaBuscar = (texto) => page.waitForResponse((r) => r.url().includes("/api/gestor/buscar") && r.url().includes(encodeURIComponent(texto)));
  let espera = respuestaBuscar("Ferre");
  await buscador.fill("Ferre");
  await espera;
  await page.getByRole("listbox", { name: "Resultados de búsqueda" }).getByRole("option").first().waitFor();
  const nOpc = await page.getByRole("listbox", { name: "Resultados de búsqueda" }).getByRole("option").count();
  check("Un nombre parcial da resultados del cliente", nOpc === 2);
  await page.keyboard.press("Escape");
  check("Esc cierra la lista de resultados", (await page.getByRole("listbox").count()) === 0);
  await buscador.fill("");
  espera = respuestaBuscar(F.D);
  await buscador.fill(F.D);
  await espera;
  await page.getByRole("listbox", { name: "Resultados de búsqueda" }).getByRole("option").first().waitFor();
  await page.keyboard.press("Enter");
  await page.waitForURL(new RegExp(`/gestor\\?expediente=${exp.D}`));
  check("Un folio exacto más Enter abre ese expediente", page.url().includes(`expediente=${exp.D}`));
  await abrir(page, "/gestor");
  espera = respuestaBuscar("Ferre");
  await buscador.fill("Ferre");
  await espera;
  await page.getByRole("listbox", { name: "Resultados de búsqueda" }).getByRole("option").first().waitFor();
  const esperadoPrimero = (await api("gestor", "GET", "/api/gestor/buscar?q=Ferre")).json.resultados[1].id;
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/gestor\?expediente=/);
  check("Las flechas y Enter eligen el resultado marcado", page.url().includes(`expediente=${esperadoPrimero}`));
  await abrir(page, "/gestor");
  await buscador.fill("Ferre");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/gestor\/expedientes\?q=Ferre/);
  check("Enter sin elegir lleva a la lista filtrada", igual(await folios(page), "A", "E"));
  await ctx.close();

  // 7. API de búsqueda: parámetros hostiles, límite y datos expuestos.
  for (const hostil of ["'", "%", "_", "\\", "' OR 1=1 --", "%_\\%"]) {
    const respuesta = await api("gestor", "GET", `/api/gestor/buscar?q=${encodeURIComponent(hostil)}`);
    check(`La búsqueda «${hostil}» no rompe ni devuelve todo`, respuesta.status === 200 && Array.isArray(respuesta.json?.resultados) && respuesta.json.resultados.length === 0);
  }
  const unaLetra = await api("gestor", "GET", "/api/gestor/buscar?q=I");
  check("Menos de 2 caracteres no consulta la base", unaLetra.status === 200 && unaLetra.json.resultados.length === 0);
  const bruto = await api("gestor", "GET", "/api/gestor/buscar?q=Ferre");
  check("La respuesta no incluye correos ni teléfonos", !/email|correo|telefono/i.test(bruto.texto) && !bruto.texto.includes("example.invalid") && !bruto.texto.includes(telefonoFicticio));
  check("La respuesta no se guarda en caché", (await fetch(`${base}/api/gestor/buscar?q=Ferre`, { headers: { cookie: `conecta-session=${tokens.gestor}` } })).headers.get("cache-control")?.includes("no-store") === true);

  // 8. Modo oscuro (M1).
  ctx = await contexto("gestor", { oscuro: true });
  page = await ctx.newPage();
  for (const ruta of ["/gestor/expedientes", "/gestor/clientes"]) {
    await abrir(page, ruta);
    const { blancos, bajos, revisados } = await page.evaluate(auditoria, "main, main *");
    check(`Oscuro · ${ruta}: sin fondos blancos y contraste ≥ 4.5:1 (${revisados} textos)`, revisados > 10 && blancos.length === 0 && bajos.length === 0);
    if (blancos.length || bajos.length) console.log("      ", [...blancos, ...bajos].slice(0, 8).join(" | "));
  }
  await abrir(page, "/gestor");
  await page.getByRole("combobox", { name: "Buscar folio o cliente" }).fill("Ferre");
  await page.getByRole("listbox", { name: "Resultados de búsqueda" }).getByRole("option").first().waitFor();
  const oscuro = await page.evaluate(auditoria, '[data-buscador-gestor], [data-buscador-gestor] *');
  check("Oscuro · buscador con resultados: sin blancos y contraste ≥ 4.5:1", oscuro.revisados > 2 && oscuro.blancos.length === 0 && oscuro.bajos.length === 0);
  await ctx.close();

  // 9. Celular.
  ctx = await contexto("gestor", { viewport: { width: 390, height: 844 } });
  page = await ctx.newPage();
  for (const ruta of ["/gestor/expedientes", "/gestor/clientes", "/gestor"]) {
    await abrir(page, ruta);
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`A 390 × 844, ${ruta} no tiene scroll horizontal`, desborde <= 0);
  }
  await abrir(page, "/gestor/expedientes");
  check("En celular la lista se ve como tarjetas y no como tabla", (await page.locator('[data-vista="tarjetas"]').isVisible()) && !(await page.locator('[data-vista="tabla"]').isVisible()));
  const tarjetas = await page.locator('[data-vista="tarjetas"] li').evaluateAll((nodos) => nodos.every((nodo) => { const caja = nodo.getBoundingClientRect(); return caja.left >= 0 && caja.right <= window.innerWidth; }));
  check("Las tarjetas caben completas en 390 px", tarjetas && (await page.locator('[data-vista="tarjetas"] li').count()) === 6);
  check("En celular el buscador no está en la barra", !(await page.locator("[data-buscador-gestor]").isVisible()));
  await ctx.close();

  // 10. Diseño intacto.
  const disenio = execFileSync("git", ["diff", "c01d6eb", "--", "app/globals.css", "components/ui.tsx"], { cwd: root, encoding: "utf8" });
  check("git diff c01d6eb de globals.css y ui.tsx está vacío", disenio.trim() === "");
  const shell = execFileSync("git", ["diff", "55c69e4", "-U0", "--", "components/AppShell.tsx"], { cwd: root, encoding: "utf8" });
  const quitadas = shell.split("\n").filter((linea) => /^-/.test(linea) && !/^---/.test(linea));
  const agregadas = shell.split("\n").filter((linea) => /^\+/.test(linea) && !/^\+\+\+/.test(linea));
  check("En AppShell solo se agregan el buscador y los enlaces del menú (E2 suma «Reportes»)", quitadas.length === 0 && agregadas.length <= 5 && agregadas.every((linea) => /BuscadorGestor|\/gestor\/(expedientes|clientes|reportes)/.test(linea)));

  if (process.env.CAPTURAS === "1") {
    const salida = path.resolve(process.env.CAPTURAS_DIR ?? path.join(root, "docs", "reporte", "capturas"));
    fs.mkdirSync(salida, { recursive: true });
    ctx = await contexto("gestor");
    page = await ctx.newPage();
    await abrir(page, "/gestor/expedientes?semaforo=riesgo");
    await page.screenshot({ path: path.join(salida, "61-e1-expedientes-filtros.png"), fullPage: true });
    await abrir(page, "/gestor/clientes");
    await page.screenshot({ path: path.join(salida, "62-e1-clientes.png"), fullPage: true });
    await abrir(page, "/gestor");
    await page.getByRole("combobox", { name: "Buscar folio o cliente" }).fill("Ferre");
    await page.getByRole("listbox", { name: "Resultados de búsqueda" }).getByRole("option").first().waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(salida, "63-e8-buscador-resultados.png") });
    await ctx.close();
    ctx = await contexto("gestor", { viewport: { width: 390, height: 844 } });
    page = await ctx.newPage();
    await abrir(page, "/gestor/expedientes");
    await page.screenshot({ path: path.join(salida, "64-e1-expedientes-celular.png"), fullPage: true });
    await ctx.close();
    check("Se generaron las capturas E1/E8 61 a 64", ["61-e1-expedientes-filtros", "62-e1-clientes", "63-e8-buscador-resultados", "64-e1-expedientes-celular"].every((n) => fs.existsSync(path.join(salida, `${n}.png`))));
  }

  // 11. Límite de 8 resultados (se crean 4 expedientes más para superar el tope).
  for (let i = 0; i < 4; i += 1) await crear(clientes.lacteos, ids.gestor);
  const limite = await api("gestor", "GET", "/api/gestor/buscar?q=IDC");
  check("La búsqueda devuelve como máximo 8 resultados", limite.status === 200 && limite.json.resultados.length === 8);
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la suite E1E8:", error);
} finally {
  await browser?.close();
  database?.close();
  if (servidor && servidor.exitCode === null) {
    servidor.kill();
    await new Promise((resolve) => servidor.once("exit", resolve));
  }
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
if (failed) process.exitCode = 1;
