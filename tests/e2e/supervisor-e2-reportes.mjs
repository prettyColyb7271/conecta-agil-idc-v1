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
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-e2-"));
const puerto = 3228;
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
  gestor2: ["gestor2.e2@example.invalid", "Gestora Dos Ficticia", "coordinador_idc"],
  gestor3: ["gestor3.e2@example.invalid", "Gestor Tres Ficticio", "coordinador_idc"],
};
const telefonoFicticio = "6621112233";
const clienteHostil = '=HYPERLINK("x")';
const RANGO = "periodo=rango&desde=2026-01-01&hasta=2099-12-31";
const INHABIL = "2026-03-11";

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
  throw new Error(`Servidor E2 no respondió: ${salida.slice(-3000)}`);
}

async function api(rol, metodo, ruta, cuerpo) {
  const headers = rol ? { cookie: `conecta-session=${tokens[rol]}` } : {};
  if (cuerpo !== undefined) { headers.origin = base; headers["content-type"] = "application/json"; }
  const respuesta = await fetch(`${base}${ruta}`, { method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo), redirect: "manual" });
  const bytes = Buffer.from(await respuesta.arrayBuffer());
  const texto = bytes.toString("utf8");
  let json = null;
  try { json = JSON.parse(texto); } catch {}
  return { status: respuesta.status, bytes, texto, json, ubicacion: respuesta.headers.get("location"), cabeceras: respuesta.headers };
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

// Cálculo independiente (no usa el código de la aplicación): días hábiles inclusivos con una lista de inhábiles.
function habiles(inicio, fin, inhabiles = [INHABIL]) {
  let total = 0;
  for (const dia = new Date(`${inicio}T12:00:00.000Z`); dia <= new Date(`${fin}T12:00:00.000Z`); dia.setUTCDate(dia.getUTCDate() + 1)) {
    const clave = dia.toISOString().slice(0, 10);
    const semana = dia.getUTCDay();
    if (semana !== 0 && semana !== 6 && !inhabiles.includes(clave)) total += 1;
  }
  return total;
}
const hoyClave = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Hermosillo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const iso = (clave) => `${clave}T18:00:00.000Z`;
const ddmmaaaa = (clave) => clave.split("-").reverse().join("/");

function analizarCsv(texto) {
  const filas = [];
  let fila = [];
  let celda = "";
  let comillas = false;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { celda += '"'; i += 1; } else if (c === '"') comillas = false; else celda += c;
    } else if (c === '"') comillas = true;
    else if (c === ",") { fila.push(celda); celda = ""; }
    else if (c === "\r" && texto[i + 1] === "\n") { fila.push(celda); filas.push(fila); fila = []; celda = ""; i += 1; }
    else celda += c;
  }
  return filas;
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
      const id = `usuario-e2-${clave}`;
      database.prepare("INSERT INTO users (id, email, display_name, role, status, password_hash, email_verified_at, created_at, updated_at, must_change_password) VALUES (?, ?, ?, ?, 'activo', 'fixture', ?, ?, ?, 0)")
        .run(id, correo, nombre, rol, ahora, ahora, ahora);
      usuario = { id };
    }
    ids[clave] = usuario.id;
    tokens[clave] = crypto.randomBytes(32).toString("hex");
    database.prepare("INSERT INTO sessions (id, user_id, session_token_hash, expires_at, created_at, last_seen_at, mfa_recent_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(`sesion-e2-${clave}`, usuario.id, crypto.createHash("sha256").update(tokens[clave]).digest("hex"), expira, ahora, ahora, ahora);
  }
  database.prepare("INSERT OR REPLACE INTO user_mfa (user_id, secret_ciphertext, secret_iv, secret_auth_tag, enabled_at, last_used_step, created_at, updated_at) VALUES (?, 'fixture', 'fixture', 'fixture', ?, NULL, ?, ?)")
    .run(ids.admin, ahora, ahora, ahora);
  database.prepare("UPDATE users SET telefono_contacto = ? WHERE id = ?").run(telefonoFicticio, ids.cliente);
  const clientes = {};
  for (const [clave, nombre] of [["norte", "Ferretería Ficticia Norte"], ["sur", "Panificadora Ficticia Sur"], ["hostil", clienteHostil]]) {
    clientes[clave] = `cliente-e2-${clave}`;
    database.prepare("INSERT INTO users (id, email, display_name, role, status, password_hash, email_verified_at, created_at, updated_at, must_change_password, telefono_contacto) VALUES (?, ?, ?, 'cliente', 'activo', 'fixture', ?, ?, ?, 0, ?)")
      .run(clientes[clave], `${clave}.e2@example.invalid`, nombre, ahora, ahora, ahora, telefonoFicticio);
  }
  // Un solo día inhábil conocido, para que los promedios se calculen a mano.
  database.exec("DELETE FROM dias_inhabiles");
  database.prepare("INSERT INTO dias_inhabiles (fecha, motivo, updated_by, updated_at) VALUES (?, 'Prueba E2', NULL, NULL)").run(INHABIL);
  database.close();
  database = null;

  await levantar();
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const crear = async (cliente, responsable) => (await api("gestor", "POST", "/api/expedientes", { clienteId: cliente, habilitado: true, responsableId: responsable })).json?.expediente?.id;
  database = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  database.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000");
  const semilla = database.prepare("SELECT id FROM expedientes WHERE folio = 'IDC-DEMO-0001'").get().id;
  const exp = {
    T1: await crear(clientes.norte, ids.gestor),
    T2: await crear(clientes.sur, ids.gestor2),
    R1: await crear(clientes.norte, ids.gestor),
    R2: await crear(clientes.sur, ids.gestor2),
    R3: await crear(clientes.norte, ids.gestor),
    R4: await crear(clientes.hostil, ids.gestor3),
    T3: await crear(clientes.norte, ids.gestor),
  };
  check("Los 7 expedientes ficticios se crearon por la API del gestor", Object.values(exp).every(Boolean) && new Set(Object.values(exp)).size === 7);
  const folio = Object.fromEntries(Object.entries({ ...exp, S: semilla }).map(([clave, id]) => [clave, database.prepare("SELECT folio FROM expedientes WHERE id = ?").get(id).folio]));

  // Cada Gate: [código, estado, inicio, cierre, plazo]
  const fijar = (id, alta, gates, extra = {}) => {
    database.prepare("UPDATE expedientes SET created_at = ?, updated_at = ?, status = ? WHERE id = ?").run(iso(alta), iso(alta), extra.terminado ? "cerrado" : "activo", id);
    for (const [codigo, estado, inicio, cierre, plazo] of gates) {
      database.prepare("UPDATE gates SET status = ?, inicio_at = ?, closed_at = ?, plazo_dias_habiles = ? WHERE expediente_id = ? AND gate_code = ?")
        .run(estado, inicio ? iso(inicio) : null, cierre ? iso(cierre) : null, plazo, id, codigo);
    }
    if (extra.validar) database.prepare("UPDATE expediente_requirements SET status = 'validado_idc' WHERE expediente_id = ?").run(id);
    if (extra.bt) database.prepare("UPDATE expedientes SET nivel_tension = 'BT' WHERE id = ?").run(id);
  };
  const PLAZOS = { G0: 1, G1: 5, G2: 2, G3: 2, G4: 6, G5: 2, G6: 2, G7: 2 };
  const cerrado = (codigo, inicio, cierre) => [codigo, "cerrado", inicio, cierre, PLAZOS[codigo]];
  // T1 (febrero) y T2 (marzo, con el inhábil del 11) terminan con tiempos conocidos: 1/5/3/2/7/2/2/2 = 17 y 1/4/3/2/5/2/2/2 = 14.
  fijar(exp.T1, "2026-02-02", [cerrado("G0", "2026-02-02", "2026-02-02"), cerrado("G1", "2026-02-02", "2026-02-06"), cerrado("G2", "2026-02-06", "2026-02-10"), cerrado("G3", "2026-02-10", "2026-02-11"),
    cerrado("G4", "2026-02-11", "2026-02-19"), cerrado("G5", "2026-02-19", "2026-02-20"), cerrado("G6", "2026-02-20", "2026-02-23"), cerrado("G7", "2026-02-23", "2026-02-24")], { terminado: true });
  fijar(exp.T2, "2026-03-09", [cerrado("G0", "2026-03-09", "2026-03-09"), cerrado("G1", "2026-03-09", "2026-03-13"), cerrado("G2", "2026-03-13", "2026-03-17"), cerrado("G3", "2026-03-17", "2026-03-18"),
    cerrado("G4", "2026-03-18", "2026-03-24"), cerrado("G5", "2026-03-24", "2026-03-25"), cerrado("G6", "2026-03-25", "2026-03-26"), cerrado("G7", "2026-03-26", "2026-03-27")], { terminado: true });
  fijar(exp.R1, "2026-02-03", [cerrado("G0", "2026-02-03", "2026-02-03"), ["G1", "abierto", "2026-02-03", null, 5]]);
  fijar(exp.R2, "2026-03-02", [["G0", "abierto", "2026-03-02", null, 1]]);
  fijar(exp.R4, "2026-02-10", [cerrado("G0", "2026-02-10", "2026-02-10"), ["G1", "abierto", hoyClave, null, 22]], { validar: true, bt: true });
  // T3 queda fuera del periodo (diciembre de 2025) y con tiempos enormes: si entrara, cambiaría los promedios.
  fijar(exp.T3, "2025-12-01", [cerrado("G0", "2025-12-01", "2025-12-30"), cerrado("G1", "2025-12-01", "2025-12-31"), ["G2", "abierto", "2025-12-31", null, 2]]);
  fijar(semilla, hoyClave, [["G0", "abierto", hoyClave, null, 22]], { validar: true });
  database.prepare("UPDATE expedientes SET created_at = ?, updated_at = ? WHERE id = ?").run(iso(hoyClave), iso(hoyClave), semilla);
  // R3 queda como lo crea la API: Gate 1 abierto hoy con requisitos por completar (con riesgo).
  database.prepare("UPDATE expedientes SET gestor_id = ? WHERE id = ?").run(ids.gestor, semilla);

  // 1. Permisos.
  for (const rol of ["cliente", "admin"]) {
    const pagina = await api(rol, "GET", "/gestor/reportes");
    check(`${rol} no puede abrir /gestor/reportes`, pagina.status === 403 || pagina.status === 404 || (pagina.status >= 300 && pagina.status < 400 && !pagina.ubicacion?.includes("/gestor/reportes")));
    check(`${rol} recibe 403 en el CSV`, (await api(rol, "GET", `/api/gestor/reportes/csv?${RANGO}`)).status === 403);
  }
  const sinSesion = await api(null, "GET", `/api/gestor/reportes/csv?${RANGO}`);
  check("Sin sesión el CSV no entrega datos", sinSesion.status === 401 || sinSesion.status === 403 || (sinSesion.status >= 300 && sinSesion.status < 400));
  check("El gestor sí abre /gestor/reportes", (await api("gestor", "GET", "/gestor/reportes")).status === 200);

  // 2. Números del reporte (todos los responsables, periodo amplio).
  let ctx = await contexto("gestor");
  let page = await ctx.newPage();
  const metrica = async (etiqueta) => (await page.locator('[data-seccion="resumen"] p', { hasText: new RegExp(`^${etiqueta}$`) }).locator("xpath=following-sibling::p[1]").innerText()).trim();
  const filasTiempo = async () => page.locator('[data-seccion="tiempos"] tbody tr').evaluateAll((filas) => filas.map((fila) => ({ gate: fila.getAttribute("data-gate"), excede: fila.getAttribute("data-excede"), celdas: Array.from(fila.querySelectorAll("td")).map((td) => td.textContent.trim()) })));
  await abrir(page, `/gestor/reportes?${RANGO}`);
  check("El resumen cuenta 7 expedientes del periodo (T3 queda fuera)", await metrica("Expedientes en el periodo") === "7");
  check("El resumen: 5 en curso, 2 terminados, 2 atrasados y 1 con riesgo",
    await metrica("En curso") === "5" && await metrica("Terminados") === "2" && await metrica("Atrasados ahora") === "2" && await metrica("Con riesgo ahora") === "1");
  const porGate = await page.locator('[data-seccion="por-gate"] [role="img"]').evaluateAll((nodos) => nodos.map((nodo) => nodo.getAttribute("aria-label")));
  check("Expedientes por Gate: Gate 1 tiene 3 (R2, R3 y la semilla), Gate 2 tiene 2 (R1 y R4) y el resto 0",
    porGate.length === 8 && porGate[0].endsWith(": 3 en curso") && porGate[1].endsWith(": 2 en curso") && porGate.slice(2).every((texto) => texto.endsWith(": 0 en curso")));
  const tiempos = await filasTiempo();
  const esperadoTiempos = [["4", "1", "1", "1"], ["2", "4,5", "5", "5"], ["2", "3", "3", "2"], ["2", "2", "2", "2"], ["2", "6", "7", "6"], ["2", "2", "2", "2"], ["2", "2", "2", "2"], ["2", "2", "2", "2"]];
  check("Tiempo por Gate: cerrados, promedio, máximo y plazo coinciden con el cálculo a mano (incluye el inhábil del 11/03)",
    tiempos.length === 8 && tiempos.every((fila, i) => fila.celdas[1] === esperadoTiempos[i][0] && fila.celdas[2].startsWith(esperadoTiempos[i][1]) && fila.celdas[3] === esperadoTiempos[i][2] && fila.celdas[4] === esperadoTiempos[i][3]));
  check("Solo el Gate 3 (promedio 3 contra plazo 2) sale marcado como excedido", tiempos.filter((fila) => fila.excede === "si").map((fila) => fila.gate).join() === "3" && tiempos[2].celdas[2].includes("Excede el plazo"));
  check("El Gate 5 (promedio 6 = plazo 6) no se marca", tiempos[4].excede === "no");
  const rojo = await page.locator('[data-seccion="tiempos"] tr[data-gate="3"] td').nth(2).evaluate((td, vecina) => { const c = (n) => getComputedStyle(n).color; return td.className.includes("text-red-700") && c(td) !== c(td.previousElementSibling) && /^(lab|oklab|rgb)/.test(c(td)); });
  check("El promedio excedido se pinta en rojo", rojo === true);
  const total = (await page.locator('[data-seccion="total"]').innerText()).replace(/\s+/g, " ");
  check("Total del trámite: 2 terminados, promedio 15,5, mínimo 14, máximo 17 y meta 22", /Promedio 15,5/i.test(total) && /Mínimo 14/i.test(total) && /Máximo 17/i.test(total) && /Meta 22/i.test(total) && /2 expedientes terminados/.test(total) && /Dentro de la meta/.test(total));

  // 3. Retrasos: orden y días de atraso.
  const retrasos = await page.locator('[data-seccion="retrasos"] tbody tr').evaluateAll((filas) => filas.map((fila) => ({ folio: fila.getAttribute("data-folio"), celdas: Array.from(fila.querySelectorAll("td")).map((td) => td.textContent.trim()) })));
  const atrasoR1 = habiles("2026-02-03", hoyClave) - 5;
  const atrasoR2 = habiles("2026-03-02", hoyClave) - 1;
  check("Retrasos: solo R1 y R2, el más atrasado primero", retrasos.map((fila) => fila.folio).join() === [folio.R1, folio.R2].join());
  check(`Retrasos: R1 con ${atrasoR1} y R2 con ${atrasoR2} días de atraso, con Gate, cliente y responsable`,
    retrasos[0]?.celdas[3] === String(atrasoR1) && retrasos[1]?.celdas[3] === String(atrasoR2) && atrasoR1 > atrasoR2
    && retrasos[0].celdas[2].startsWith("Gate 2") && retrasos[1].celdas[2].startsWith("Gate 1") && retrasos[0].celdas[4] === usuarios.gestor[1] && retrasos[1].celdas[4] === usuarios.gestor2[1]);
  check("El folio de Retrasos enlaza al expediente", (await page.locator(`[data-seccion="retrasos"] tr[data-folio="${folio.R1}"] a`).getAttribute("href")).includes(`/gestor?expediente=${exp.R1}`));

  // 4. Filtros: periodo y responsable cambian los números y viven en la URL.
  await abrir(page, `/gestor/reportes?${RANGO}&responsable=${ids.gestor2}`);
  check("Filtro por responsable (Gestora Dos): 2 expedientes, 1 terminado y 1 atrasado", await metrica("Expedientes en el periodo") === "2" && await metrica("Terminados") === "1" && await metrica("Atrasados ahora") === "1");
  const tiemposG2 = await filasTiempo();
  check("Con ese responsable el Gate 3 promedia 3 (solo T2) y el Gate 2 promedia 4", tiemposG2[2].celdas[1] === "1" && tiemposG2[1].celdas[2].startsWith("4"));
  check("El total del trámite cambia a 14 (solo T2)", /Promedio 14/i.test((await page.locator('[data-seccion="total"]').innerText()).replace(/\s+/g, " ")));
  check("La URL conserva el responsable y el periodo, y el formulario los muestra",
    page.url().includes(`responsable=${ids.gestor2}`) && page.url().includes("periodo=rango") && await page.locator('select[name="responsable"]').inputValue() === ids.gestor2 && await page.locator('input[name="desde"]').inputValue() === "2026-01-01");
  await abrir(page, `/gestor/reportes?${RANGO}&responsable=mis`);
  check("«Mis expedientes» (gestor demo): T1, R1, R3 y la semilla = 4", await metrica("Expedientes en el periodo") === "4");
  await abrir(page, `/gestor/reportes?${RANGO}&tension=BT`);
  check("Filtro BT: solo R4 (1 expediente, en curso)", await metrica("Expedientes en el periodo") === "1" && await metrica("En curso") === "1");
  await abrir(page, "/gestor/reportes?periodo=rango&desde=2025-12-01&hasta=2025-12-31");
  check("Rango de diciembre de 2025: solo T3 (en curso, atrasado)", await metrica("Expedientes en el periodo") === "1" && await metrica("Atrasados ahora") === "1");
  await abrir(page, "/gestor/reportes?periodo=rango&desde=2030-01-01&hasta=2030-12-31");
  check("Sin datos: las 5 secciones dicen «No hay expedientes en este periodo» y no hay error",
    (await page.getByText("No hay expedientes en este periodo").count()) >= 4 && !(await page.locator("body").innerText()).includes("Algo salió mal"));
  await abrir(page, "/gestor/reportes?periodo=rango&desde=basura&hasta=2026-01-01");
  check("Un rango inválido vuelve a «Este año» sin romperse", await page.locator('select[name="periodo"]').inputValue() === "anio");
  await abrir(page, "/gestor/reportes?periodo=mes");
  const claveMes = hoyClave.slice(0, 7);
  const altasMes = [["S", hoyClave], ["R3", hoyClave], ["R4", "2026-02-10"], ["R1", "2026-02-03"], ["R2", "2026-03-02"], ["T1", "2026-02-02"], ["T2", "2026-03-09"], ["T3", "2025-12-01"]].filter(([, alta]) => alta.startsWith(claveMes)).length;
  check(`Filtro «Este mes» cuenta los ${altasMes} expedientes dados de alta en el mes actual`, await metrica("Expedientes en el periodo") === String(altasMes));
  await ctx.close();

  // 5. CSV.
  const csv = await api("gestor", "GET", `/api/gestor/reportes/csv?${RANGO}`);
  const texto = csv.bytes.subarray(3).toString("utf8");
  check("El CSV empieza con BOM UTF-8", csv.status === 200 && csv.bytes[0] === 0xef && csv.bytes[1] === 0xbb && csv.bytes[2] === 0xbf);
  check("El CSV es text/csv UTF-8, no se guarda en caché y usa el nombre reporte-conecta-agil-AAAA-MM-DD.csv",
    csv.cabeceras.get("content-type")?.startsWith("text/csv") && csv.cabeceras.get("cache-control") === "no-store" && new RegExp(`filename="reporte-conecta-agil-${hoyClave}\\.csv"`).test(csv.cabeceras.get("content-disposition") ?? ""));
  check("El CSV termina cada línea con \\r\\n", !/[^\r]\n/.test(texto) && texto.endsWith("\r\n"));
  const filas = analizarCsv(texto);
  check("El CSV trae el encabezado de 11 columnas y 7 filas de expedientes",
    filas[0].join("|") === "Folio|Cliente|MT/BT|Responsable|Fecha de alta|Gate actual|Días en el Gate actual|Plazo del Gate|Semáforo|Días de atraso|Fecha de término" && filas.length === 8 && filas.every((fila) => fila.length === 11));
  const porFolio = Object.fromEntries(filas.slice(1).map((fila) => [fila[0], fila]));
  check("Fila de T1 (terminado): alta 02/02/2026, Gate 8, «Terminado» y término 24/02/2026",
    porFolio[folio.T1]?.[4] === "02/02/2026" && porFolio[folio.T1][5].startsWith("Gate 8") && porFolio[folio.T1][8] === "Terminado" && porFolio[folio.T1][10] === "24/02/2026" && porFolio[folio.T1][6] === "");
  check(`Fila de R1: Gate 2, día ${habiles("2026-02-03", hoyClave)} de 5, Atrasado, ${atrasoR1} días de atraso y responsable`,
    porFolio[folio.R1]?.[5].startsWith("Gate 2") && porFolio[folio.R1][6] === String(habiles("2026-02-03", hoyClave)) && porFolio[folio.R1][7] === "5" && porFolio[folio.R1][8] === "Atrasado" && porFolio[folio.R1][9] === String(atrasoR1) && porFolio[folio.R1][3] === usuarios.gestor[1]);
  check("Fila de R3: Con riesgo; fila de R4: BT y En tiempo; fila de la semilla: En tiempo",
    porFolio[folio.R3]?.[8] === "Con riesgo" && porFolio[folio.R4]?.[2] === "BT" && porFolio[folio.R4][8] === "En tiempo" && porFolio[folio.S]?.[8] === "En tiempo");
  check("El cliente `=HYPERLINK(\"x\")` sale neutralizado y escapado: '=HYPERLINK(\"\"x\"\")", texto.includes(`"'=HYPERLINK(""x"")"`) && porFolio[folio.R4]?.[1] === `'=HYPERLINK("x")` && !filas.slice(1).some((fila) => /^[=+\-@\t\r]/.test(fila[1])));
  check("El CSV no contiene correos (@) ni teléfonos", !texto.includes("@") && !texto.includes(telefonoFicticio) && !/example\.invalid/.test(texto));
  const evento = database.prepare("SELECT actor_id, actor_role, metadata_json, entity_type FROM audit_events WHERE event_type = 'reporte_exportado' ORDER BY rowid DESC").get();
  const meta = evento ? JSON.parse(evento.metadata_json) : {};
  check("La bitácora registra reporte_exportado con usuario, fecha y filtros", Boolean(evento) && evento.actor_id === ids.gestor && evento.actor_role === "coordinador_idc" && meta.periodo === "rango" && meta.desde === "2026-01-01" && meta.hasta === "2099-12-31");
  const crudo = evento?.metadata_json ?? "";
  check("…y sin el contenido del reporte (sin folios, clientes ni nombres)", meta.filas === 7 && !Object.values(folio).some((valor) => crudo.includes(valor)) && !crudo.includes("Ficticia") && !crudo.includes("HYPERLINK"));
  const filtrado = await api("gestor", "GET", `/api/gestor/reportes/csv?${RANGO}&tension=BT`);
  check("El CSV respeta los filtros (BT = 1 fila)", analizarCsv(filtrado.bytes.subarray(3).toString("utf8")).length === 2);
  const antes = database.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE event_type = 'reporte_exportado'").get().n;
  await api("cliente", "GET", `/api/gestor/reportes/csv?${RANGO}`);
  check("Un 403 no deja evento de exportación", database.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE event_type = 'reporte_exportado'").get().n === antes);

  // 6. Impresión.
  ctx = await contexto("gestor");
  page = await ctx.newPage();
  await abrir(page, `/gestor/reportes?${RANGO}`);
  check("En pantalla el encabezado de impresión está oculto", !(await page.locator("[data-impresion-encabezado]").isVisible()));
  check("Existen la barra, el menú y el chat flotante en pantalla", await page.locator("header").first().isVisible() && await page.locator("aside").isVisible() && (await page.locator("[data-chat-flotante]").count()) > 0);
  check("Hay botón «Imprimir o guardar PDF» y enlace «Descargar CSV»", await page.getByRole("button", { name: "Imprimir o guardar PDF" }).isVisible() && (await page.getByRole("link", { name: "Descargar CSV" }).getAttribute("href"))?.startsWith("/api/gestor/reportes/csv?periodo=rango"));
  await page.emulateMedia({ media: "print" });
  const impresion = await page.evaluate(() => {
    const visible = (selector) => Array.from(document.querySelectorAll(selector)).some((nodo) => { const estilo = getComputedStyle(nodo); const caja = nodo.getBoundingClientRect(); return estilo.display !== "none" && estilo.visibility !== "hidden" && caja.width > 0 && caja.height > 0; });
    const encabezado = document.querySelector("[data-impresion-encabezado]");
    return {
      barra: visible("body header:not(main *)"), menu: visible("aside"), chat: visible("[data-chat-flotante]"), botones: visible("button"),
      titulo: encabezado?.querySelector("h1")?.textContent, tituloVisible: encabezado ? getComputedStyle(encabezado).display !== "none" : false,
      filtros: encabezado?.querySelectorAll("p")[0]?.textContent, fecha: document.querySelector("[data-fecha-impresion]")?.textContent,
      fondo: getComputedStyle(document.body).backgroundColor, panel: getComputedStyle(document.querySelector("table[data-seccion='tiempos']").parentElement).backgroundColor,
    };
  });
  check("Impresión: la barra, el menú, el chat flotante y los botones no se ven", !impresion.barra && !impresion.menu && !impresion.chat && !impresion.botones);
  check("Impresión: se ven el título, los filtros usados y la fecha y hora de impresión",
    impresion.tituloVisible && impresion.titulo === "Reporte de expedientes · Conecta Ágil IDC" && impresion.filtros.includes("Periodo: Rango de fechas (01/01/2026 al 31/12/2099)") && impresion.filtros.includes("Tensión: MT y BT") && /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(impresion.fecha ?? ""));
  check("Impresión en claro: fondo blanco", impresion.fondo === "rgb(255, 255, 255)" && impresion.panel === "rgb(255, 255, 255)");
  const filasAltas = await page.locator("tbody tr").evaluateAll((trs) => trs.every((tr) => getComputedStyle(tr).breakInside === "avoid" || getComputedStyle(tr).pageBreakInside === "avoid"));
  check("Impresión: las filas de tabla no se cortan entre páginas", filasAltas);
  await ctx.close();
  ctx = await contexto("gestor", { oscuro: true });
  page = await ctx.newPage();
  await abrir(page, `/gestor/reportes?${RANGO}`);
  const oscuroPantalla = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ media: "print" });
  const oscuroImpresion = await page.evaluate(() => {
    const fondos = Array.from(document.querySelectorAll("main, main .bg-white, main .bg-slate-50, main table, main thead")).map((nodo) => getComputedStyle(nodo).backgroundColor);
    const textos = Array.from(document.querySelectorAll("main h1, main td, main th, main p")).filter((nodo) => nodo.getBoundingClientRect().width > 0).map((nodo) => getComputedStyle(nodo).color);
    const oscuro = (color) => { const [r, g, b] = color.match(/\d+/g).map(Number); return (r + g + b) / 3 < 140; };
    return { cuerpo: getComputedStyle(document.body).backgroundColor, fondos, textosOscuros: textos.length > 5 && textos.every(oscuro) };
  });
  check("En modo oscuro la pantalla sí es oscura (control)", oscuroPantalla !== "rgb(255, 255, 255)" && oscuroPantalla !== "rgba(0, 0, 0, 0)");
  check("En modo oscuro la impresión sale con fondo blanco y texto oscuro", oscuroImpresion.cuerpo === "rgb(255, 255, 255)" && oscuroImpresion.fondos.every((color) => color === "rgb(255, 255, 255)" || color === "rgba(0, 0, 0, 0)" || color === "rgb(241, 245, 249)" || color === "rgb(248, 250, 252)") && oscuroImpresion.textosOscuros);
  await page.emulateMedia({ media: "screen" });
  const { blancos, bajos, revisados } = await page.evaluate(auditoria, "main, main *");
  check(`Oscuro (M1): sin fondos blancos y contraste ≥ 4.5:1 (${revisados} textos)`, revisados > 30 && blancos.length === 0 && bajos.length === 0);
  if (blancos.length || bajos.length) console.log("      ", [...blancos, ...bajos].slice(0, 8).join(" | "));
  await ctx.close();

  // 7. Celular.
  ctx = await contexto("gestor", { viewport: { width: 390, height: 844 } });
  page = await ctx.newPage();
  await abrir(page, `/gestor/reportes?${RANGO}`);
  const movil = await page.evaluate(() => ({
    desborde: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    paneles: Array.from(document.querySelectorAll("table[data-seccion]")).map((tabla) => { const caja = tabla.closest(".overflow-x-auto") ?? tabla.parentElement; const r = caja.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth; }),
  }));
  check("A 390 × 844 no hay scroll horizontal de la página", movil.desborde <= 0);
  check("Las tablas anchas hacen scroll dentro de su panel, que cabe en pantalla", movil.paneles.length === 2 && movil.paneles.every(Boolean));
  await ctx.close();

  // 8. Diseño intacto.
  const disenio = execFileSync("git", ["diff", "c01d6eb", "--", "app/globals.css", "components/ui.tsx"], { cwd: root, encoding: "utf8" });
  check("git diff c01d6eb de globals.css y ui.tsx está vacío", disenio.trim() === "");
  const tema = execFileSync("git", ["diff", "c01d6eb", "--stat", "--", "app/tema-oscuro.css"], { cwd: root, encoding: "utf8" });
  check("tema-oscuro.css no cambió", tema.trim() === "");
  const shell = execFileSync("git", ["diff", "8ac9b52", "-U0", "--", "components/AppShell.tsx"], { cwd: root, encoding: "utf8" });
  const cambios = shell.split("\n").filter((linea) => /^[-+]/.test(linea) && !/^(---|\+\+\+)/.test(linea));
  check("En AppShell solo se agrega el enlace «Reportes»", cambios.length === 1 && /^\+.*\/gestor\/reportes/.test(cambios[0]));
  const importa = fs.readFileSync(path.join(root, "app", "layout.tsx"), "utf8");
  check("La hoja de impresión no se importa en el layout (solo en la página de reportes)", !importa.includes("reportes-impresion") && fs.readFileSync(path.join(root, "app", "gestor", "reportes", "page.tsx"), "utf8").includes("reportes-impresion.css"));

  if (process.env.CAPTURAS === "1") {
    const salida = path.resolve(process.env.CAPTURAS_DIR ?? path.join(root, "docs", "reporte", "capturas"));
    fs.mkdirSync(salida, { recursive: true });
    ctx = await contexto("gestor");
    page = await ctx.newPage();
    await abrir(page, `/gestor/reportes?${RANGO}`);
    await page.screenshot({ path: path.join(salida, "65-e2-reportes.png"), fullPage: true });
    await page.emulateMedia({ media: "print" });
    await page.setViewportSize({ width: 794, height: 1123 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(salida, "66-e2-reportes-impresion.png"), fullPage: true });
    await ctx.close();
    check("Se generaron las capturas E2 65 y 66", ["65-e2-reportes", "66-e2-reportes-impresion"].every((n) => fs.existsSync(path.join(salida, `${n}.png`))));
  }
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la suite E2:", error);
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
