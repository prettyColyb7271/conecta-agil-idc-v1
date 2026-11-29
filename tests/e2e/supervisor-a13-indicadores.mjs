import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";

const root = path.resolve(process.argv[2] ?? process.cwd());
const port = 3216;
const base = `http://localhost:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-a13-"));
const env = {
  ...process.env,
  APP_MODE: "local",
  NEXT_PUBLIC_MODO: "local",
  LOCAL_DATA_DIR: dataDir,
  MFA_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  MFA_REQUIRED_ROLES: "admin_seguridad",
  EMAIL_TRANSPORT: "file",
  RESEND_API_KEY: "",
  ZOHO_TRANSPORT: "file",
  ZOHO_CLIENT_ID: "",
  ZOHO_CLIENT_SECRET: "",
  ZOHO_REFRESH_TOKEN: "",
  ZOHO_PORTAL_ID: "",
  ZOHO_PROJECT_ID: "",
};
let pass = 0;
let fail = 0;
let server;
let browser;
const failures = [];

function ok(name, condition) {
  if (condition) {
    pass++;
    console.log("  ✅", name);
  } else {
    fail++;
    failures.push(name);
    console.log("  ❌", name);
  }
}

class Session {
  cookies = {};
  async post(route, body) {
    const response = await fetch(`${base}${route}`, {
      method: "POST",
      headers: {
        origin: base,
        "content-type": "application/json",
        cookie: Object.entries(this.cookies).map(([name, value]) => `${name}=${value}`).join("; "),
      },
      body: JSON.stringify(body),
    });
    for (const value of response.headers.getSetCookie()) {
      const pair = value.split(";")[0];
      const index = pair.indexOf("=");
      this.cookies[pair.slice(0, index)] = pair.slice(index + 1);
    }
    return { status: response.status, json: await response.json() };
  }
}

function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let buffer = 0;
  const bytes = [];
  for (const character of secret) {
    buffer = (buffer << 5) | alphabet.indexOf(character);
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = crypto.createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function login(email, password) {
  const session = new Session();
  const response = await session.post("/api/auth/login", { email, password });
  if (response.status !== 200) throw new Error("No inició sesión una cuenta ficticia de A13.");
  return session;
}

async function contextFor(session, dark) {
  const context = await browser.newContext({ colorScheme: dark ? "dark" : "light", viewport: { width: 1366, height: 768 } });
  await context.addInitScript((value) => localStorage.setItem("conecta-prefs", JSON.stringify({ dark: value, lang: "es" })), dark);
  if (session) await context.addCookies(Object.entries(session.cookies).map(([name, value]) => ({ name, value, url: base })));
  return context;
}

try {
  const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
  execFileSync(process.execPath, [tsx, "scripts/db-migrate.ts"], { cwd: root, env, stdio: "ignore" });
  const seeded = JSON.parse(execFileSync(process.execPath, [tsx, "scripts/db-seed.ts"], { cwd: root, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
  const currentYear = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Hermosillo", year: "numeric" }).format(new Date()));
  const pastYear = currentYear - 1;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Hermosillo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const yesterday = new Date(`${today}T00:00:00.000Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const previousDate = yesterday.toISOString().slice(0, 10);
  const boundaryTime = `${today}T05:30:00.000Z`;
  const database = new DatabaseSync(path.join(dataDir, "conecta-agil.sqlite"));
  database.exec("PRAGMA busy_timeout = 5000;");
  try {
    const seed = database.prepare("SELECT id, cliente_id, gestor_id FROM expedientes LIMIT 1").get();
    if (!seed) throw new Error("Falta el expediente ficticio de A13.");
    const first = `${pastYear}-01-01T04:30:00.000Z`;
    const second = `${pastYear}-03-15T12:00:00.000Z`;
    database.prepare("UPDATE expedientes SET created_at = ? WHERE id = ?").run(first, seed.id);
    database.prepare(`INSERT INTO expedientes (id, folio, tramite, nivel_tension, habilitado, cliente_id, gestor_id, status, data_json, created_at, updated_at)
      VALUES ('a13-otro', 'IDC-A13-0002', 'interconexion_fv_mt', 'MT', 1, ?, ?, 'activo', '{}', ?, ?)`).run(seed.cliente_id, seed.gestor_id, second, second);
    for (let gate = 0; gate < 8; gate++) {
      database.prepare("INSERT INTO gates (id, expediente_id, gate_code, status, created_at) VALUES (?, 'a13-otro', ?, ?, ?)")
        .run(`a13-g${gate}`, `G${gate}`, gate === 0 ? "abierto" : "bloqueado", second);
    }
    database.prepare("UPDATE gates SET status = 'cerrado', closed_at = ? WHERE expediente_id = ? AND gate_code = 'G7'")
      .run(`${currentYear}-01-01T04:30:00.000Z`, seed.id);
    const insert = database.prepare(`INSERT INTO external_events (id, expediente_id, event_type, event_date, description, created_by, created_at, metadata_json)
      VALUES (?, ?, 'cfe_incompleto', ?, 'Reproceso ficticio', ?, ?, '{}')`);
    insert.run("a13-event-1", seed.id, `${pastYear}-03-01T04:30:00.000Z`, seed.gestor_id, second);
    insert.run("a13-event-2", seed.id, `${pastYear}-03-01`, seed.gestor_id, second);
    database.prepare("UPDATE users SET display_name = 'A13 NOMBRE PRIVADO' WHERE id = ?").run(seed.cliente_id);
    const addClient = database.prepare(`INSERT INTO users (id, email, display_name, role, status, password_hash, created_at, updated_at)
      SELECT ?, ?, 'A13 NOMBRE PRIVADO', 'cliente', ?, password_hash, created_at, updated_at FROM users WHERE id = ?`);
    for (const status of ["bloqueado", "pendiente", "baja"]) {
      addClient.run(`a13-cliente-${status}`, `a13-${status}@example.invalid`, status, seed.cliente_id);
    }
    database.prepare("UPDATE expedientes SET folio = 'A13-FOLIO-PRIVADO', data_json = ? WHERE id = ?")
      .run('{"dato":"A13 CONTENIDO PRIVADO"}', seed.id);
    database.prepare(`INSERT INTO expediente_mensajes
      (id, expediente_id, autor_id, autor_rol, cuerpo, created_at, leido_cliente_at)
      VALUES ('d1-admin-privado', ?, ?, 'cliente', 'D1 MENSAJE PRIVADO FICTICIO', ?, ?)`)
      .run(seed.id, seed.cliente_id, second, second);
    const audit = database.prepare("INSERT INTO audit_events (id, actor_id, actor_role, event_type, entity_type, metadata_json, created_at) VALUES (?, ?, 'cliente', ?, 'auth', '{}', ?)");
    audit.run("a13-login-ok-1", seed.cliente_id, "login_ok", boundaryTime);
    audit.run("a13-login-ok-2", seed.cliente_id, "login_ok", boundaryTime);
    audit.run("a13-login-fail", seed.cliente_id, "login_fallido", boundaryTime);
    audit.run("a13-alert", seed.cliente_id, "login_bloqueado", new Date().toISOString());
    const outbox = database.prepare(`INSERT INTO outbox
      (id, event_type, entity_type, entity_id, expediente_id, payload_json, status, last_attempt_at, created_at)
      VALUES (?, 'a13', ?, ?, ?, '{"dato":"A13 PAYLOAD PRIVADO"}', ?, ?, ?)`);
    outbox.run("a13-outbox-user", "usuario", seed.cliente_id, null, "enviado", boundaryTime, `${pastYear}-01-01T12:00:00Z`);
    outbox.run("a13-outbox-expediente", "expediente", seed.id, seed.id, "fallido", null, boundaryTime);
    outbox.run("a13-outbox-pending", "usuario", seed.cliente_id, null, "pendiente", null, boundaryTime);
  } finally {
    database.close();
  }
  server = spawn(process.execPath, [path.join(root, "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(port)], { cwd: root, env, stdio: "ignore" });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(`${base}/api/health`)).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!ready) throw new Error("No inició el servidor aislado de A13.");

  const dates = JSON.parse(execFileSync(process.execPath, [tsx, "-e",
    'import { formatoFecha } from "./lib/fechas.ts"; import { textoAlertaVigenciaOficio } from "./lib/vigencia-oficio.ts"; console.log(JSON.stringify([formatoFecha("2026-11-28T03:30:00.000Z"), formatoFecha("2026-11-27"), formatoFecha("2026-11-28T07:00:00.000Z"), textoAlertaVigenciaOficio({venceAt:"2026-12-02T00:00:00.000Z",diasRestantes:5,nivel:"roja"})]));',
  ], { cwd: root, env, encoding: "utf8" }));
  ok("timestamps usan Hermosillo y fechas puras conservan el día", dates[0] === "27/11/2026" && dates[1] === "27/11/2026" && dates[2] === "28/11/2026");
  ok("la vigencia del oficio conserva su fecha calendario", dates[3].includes("(02/12/2026)"));
  const emptyTimeline = JSON.parse(execFileSync(process.execPath, [tsx, "-e",
    'import { indicadoresMensuales } from "./lib/indicadores-mensuales.ts"; console.log(JSON.stringify(indicadoresMensuales([], new Date("2028-07-01T12:00:00Z"))));',
  ], { cwd: root, env, encoding: "utf8" }));
  ok("sin datos la línea temporal comienza en enero de 2026 y termina en diciembre del año actual",
    emptyTimeline.meses.length === 36 && emptyTimeline.meses[0].year === 2026 &&
    emptyTimeline.meses[0].month === 1 && emptyTimeline.meses.at(-1).year === 2028 &&
    emptyTimeline.meses.at(-1).month === 12 && emptyTimeline.meses.every((mes) =>
      mes.registrados === 0 && mes.cerrados === 0 && mes.incompletos === 0));
  const reopened = JSON.parse(execFileSync(process.execPath, [tsx, "-e",
    'import { indicadoresMensuales } from "./lib/indicadores-mensuales.ts"; console.log(JSON.stringify(indicadoresMensuales([{created_at:"2026-01-01T12:00:00Z",gates:[{gate_code:"G7",status:"bloqueado",closed_at:"2026-02-01T12:00:00Z"}]}],new Date("2026-07-01T12:00:00Z"))));',
  ], { cwd: root, env, encoding: "utf8" }));
  ok("un Gate 8 bloqueado por reapertura no se cuenta como cierre actual",
    reopened.meses.reduce((sum, mes) => sum + mes.cerrados, 0) === 0);

  const client = await login("cliente.demo@example.invalid", seeded.password);
  const manager = await login("coordinador.demo@example.invalid", seeded.password);
  const admin = await login("seguridad.demo@example.invalid", seeded.password);
  const setup = await admin.post("/api/auth/mfa", { action: "begin" });
  if (setup.status !== 200 || typeof setup.json.secret !== "string") throw new Error("No se pudo preparar MFA ficticio.");
  const confirm = await admin.post("/api/auth/mfa", { action: "confirm", code: totp(setup.json.secret) });
  if (confirm.status !== 200) throw new Error("No se pudo confirmar MFA ficticio.");

  const serverEnv = { ...env, NODE_OPTIONS: `${env.NODE_OPTIONS ?? ""} --conditions=react-server`.trim() };
  const dashboardProbe = `
    import { constants } from "node:sqlite";
    import { getDatabase } from "./lib/db/sqlite.ts";
    import { getAdminDashboardData } from "./lib/admin/dashboard.ts";
    import { getIncidentsDashboard } from "./lib/admin/incidents.ts";
    const db = getDatabase();
    const columns = new Set();
    db.setAuthorizer((action, table, column) => {
      if (action === constants.SQLITE_READ && table === "outbox") {
        columns.add(column);
        if (!["status", "last_attempt_at", "created_at"].includes(column)) return constants.SQLITE_DENY;
      }
      if (action === constants.SQLITE_READ && table === "expedientes" && ["folio", "data_json"].includes(column)) return constants.SQLITE_DENY;
      return constants.SQLITE_OK;
    });
    const data = getAdminDashboardData();
    console.log(JSON.stringify({ data, columns: [...columns], incidentCount: getIncidentsDashboard().alerts24h }));
  `;
  const dashboard = JSON.parse(execFileSync(process.execPath, [tsx, "-e", dashboardProbe],
    { cwd: root, env: serverEnv, encoding: "utf8" }));
  const yesterdayData = dashboard.data.daily.find((day) => day.fecha === previousDate);
  ok("el tablero solo consulta estado y fechas de outbox, sin payload ni folios",
    ["status", "last_attempt_at", "created_at"].every((column) => dashboard.columns.includes(column)) &&
    dashboard.columns.every((column) => ["status", "last_attempt_at", "created_at"].includes(column)));
  ok("los 14 días incluyen ceros y agrupan inicios y ambas clases de outbox en hora de Hermosillo",
    dashboard.data.daily.length === 14 && dashboard.data.daily.at(-1).fecha === today &&
    yesterdayData?.correctos === 2 && yesterdayData?.fallidos === 1 &&
    yesterdayData?.enviados === 1 && yesterdayData?.enviosFallidos === 1 &&
    dashboard.data.daily.some((day) => day.fecha !== today && day.fecha !== previousDate &&
      day.correctos === 0 && day.fallidos === 0 && day.enviados === 0 && day.enviosFallidos === 0));
  ok("MFA cuenta solo los roles obligatorios y las alertas usan las reglas existentes",
    dashboard.data.mfa.requiredTotal === 1 && dashboard.data.mfa.requiredEnabled === 1 &&
    dashboard.data.alerts.alerts24h === dashboard.incidentCount && dashboard.incidentCount > 0);
  const expandedMfa = JSON.parse(execFileSync(process.execPath, [tsx, "-e", dashboardProbe],
    { cwd: root, env: { ...serverEnv, MFA_REQUIRED_ROLES: "admin_seguridad,coordinador_idc" }, encoding: "utf8" }));
  ok("la cobertura MFA incluye los roles obligatorios configurados y excluye al cliente",
    expandedMfa.data.mfa.requiredTotal === 3 && expandedMfa.data.mfa.requiredEnabled === 1);
  const demoDir = path.join(dataDir, "demo-sin-sqlite");
  const demo = JSON.parse(execFileSync(process.execPath, [tsx, "-e",
    'import { getDemoAdminDashboardData } from "./lib/admin/dashboard.ts"; console.log(JSON.stringify(getDemoAdminDashboardData()));',
  ], { cwd: root, env: { ...serverEnv, APP_MODE: "demo", NEXT_PUBLIC_MODO: "demo", LOCAL_DATA_DIR: demoDir }, encoding: "utf8" }));
  ok("el dashboard demo lleva marca de ejemplo y no abre SQLite", demo.example && demo.daily.length === 14 && !fs.existsSync(demoDir));

  browser = await chromium.launch({ channel: "msedge", headless: true });
  const adminContext = await contextFor(admin, false);
  const adminPage = await adminContext.newPage();
  const adminResponse = await adminPage.goto(`${base}/admin`, { waitUntil: "networkidle" });
  const adminHtml = await adminPage.content();
  const adminText = await adminPage.locator("main").innerText();
  ok("el inicio del admin no recibe folios, nombres de clientes, contenido ni payload",
    adminResponse?.status() === 200 && ["A13-FOLIO-PRIVADO", "A13 NOMBRE PRIVADO", "A13 CONTENIDO PRIVADO", "A13 PAYLOAD PRIVADO", "D1 MENSAJE PRIVADO FICTICIO"].every((value) => !adminHtml.includes(value)));
  ok("el admin ve métricas de mensajes pero no el menú de conversación",
    adminText.includes("Mensajes (14 días)") && await adminPage.locator("aside").getByRole("link", { name: /Mensajes/ }).count() === 0);
  ok("las cuatro tarjetas muestran cuentas, MFA, alertas y fallos reales",
    ["Cuentas activas", "Total: 7 · Bloqueadas: 1", "Cobertura MFA de roles obligatorios", "100%", "Alertas de seguridad en 24 h", "Envíos a Zoho fallidos"]
      .every((value) => adminText.includes(value)) &&
    await adminPage.getByText("Alertas de seguridad en 24 h", { exact: true }).locator("xpath=..").evaluate((element) =>
      getComputedStyle(element).borderColor === "rgb(220, 38, 38)"));
  const loginGraph = adminPage.getByRole("heading", { name: "Inicios de sesión por día (últimos 14 días)" }).locator("xpath=ancestor::section");
  const zohoGraph = adminPage.getByRole("heading", { name: "Envíos a Zoho por día (últimos 14 días)" }).locator("xpath=ancestor::section");
  const rolesGraph = adminPage.getByRole("heading", { name: "Cuentas por rol y estado" }).locator("xpath=ancestor::section");
  const [year, month, day] = previousDate.split("-");
  ok("las gráficas muestran barras accesibles y tablas equivalentes con datos reales",
    await loginGraph.getByRole("img", { name: `${day}/${month}/${year}: 2 correctos, 1 fallidos` }).count() === 1 &&
    await zohoGraph.getByRole("img", { name: `${day}/${month}/${year}: 1 enviados, 1 fallidos` }).count() === 1 &&
    await loginGraph.locator("tbody tr").count() === 14 && await zohoGraph.locator("tbody tr").count() === 14 &&
    await rolesGraph.locator("tbody tr").count() === dashboard.data.roleStatuses.length);
  ok("los 14 días de ambas gráficas están visibles al abrir en escritorio",
    await loginGraph.getByLabel("Línea de tiempo desplazable").evaluate((element) => element.scrollWidth <= element.clientWidth) &&
    await zohoGraph.getByLabel("Línea de tiempo desplazable").evaluate((element) => element.scrollWidth <= element.clientWidth));
  ok("el desglose horizontal por rol conserva todos los estados y los paneles existentes",
    await rolesGraph.getByRole("img", { name: "Cliente: 1 activas, 1 bloqueadas, 1 pendientes, 1 bajas" }).count() === 1 &&
    ["Aviso de privacidad", "Alertas", "Accesos rápidos"].every((text) => adminText.includes(text)));
  await adminPage.setViewportSize({ width: 390, height: 844 });
  ok("las gráficas administrativas no ensanchan la página en celular",
    await adminPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await adminPage.setViewportSize({ width: 1366, height: 768 });
  if (process.env.CAPTURAS === "1") {
    const captureDir = path.resolve(process.env.CAPTURAS_DIR?.trim() || path.join(root, "docs", "reporte", "capturas"));
    fs.mkdirSync(captureDir, { recursive: true });
    await adminPage.screenshot({ path: path.join(captureDir, "37-admin-inicio-graficas.png"), fullPage: true });
  }
  await adminContext.close();
  const managerContext = await contextFor(manager, false);
  const managerPage = await managerContext.newPage();
  await managerPage.goto(`${base}/gestor`, { waitUntil: "networkidle" });
  const graphHeading = managerPage.getByRole("heading", { name: "Comportamiento de expedientes por mes (datos reales)" });
  const graph = graphHeading.locator("xpath=ancestor::section");
  const scroll = graph.getByLabel("Línea de tiempo desplazable");
  const currentMonth = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Hermosillo", month: "numeric" }).format(new Date()));
  const currentBar = graph.locator(`[data-bar-id="${currentYear}-${currentMonth}"]`);
  const isWithinScroll = (element) => element.evaluate((bar) => {
    const container = bar.closest('[aria-label="Línea de tiempo desplazable"]');
    const bounds = bar.getBoundingClientRect();
    const viewport = container.getBoundingClientRect();
    return bounds.left >= viewport.left - 1 && bounds.right <= viewport.right + 1;
  });
  ok("metas compartidas y tarjetas reales están visibles en local", await managerPage.getByRole("heading", { name: "Metas del reto (línea base → meta)" }).count() === 1 &&
    await managerPage.getByText("Horas de gestión por semana", { exact: true }).count() === 1 &&
    await managerPage.getByText("Expedientes por Gate", { exact: true }).count() === 1);
  ok("la línea temporal contiene todos los meses desde el primer año hasta diciembre actual",
    await graph.locator("[data-bar-id]").count() === 36 &&
    await graph.locator(`[data-bar-id="${pastYear - 1}-1"]`).count() === 1 &&
    await graph.locator(`[data-bar-id="${currentYear}-12"]`).count() === 1);
  ok("la gráfica abre en el año y mes actuales", await graph.getByLabel("Año de la gráfica").inputValue() === String(currentYear) && await isWithinScroll(currentBar));
  ok("los registros, cierres y eventos usan el mes de Hermosillo y conservan fechas puras",
    await graph.getByRole("img", { name: `diciembre ${pastYear - 1}: 1 registrados, 0 cerrados, 0 incompletos CFE` }).count() === 1 &&
    await graph.getByRole("img", { name: `febrero ${pastYear}: 0 registrados, 0 cerrados, 1 incompletos CFE` }).count() === 1 &&
    await graph.getByRole("img", { name: `marzo ${pastYear}: 1 registrados, 0 cerrados, 1 incompletos CFE` }).count() === 1 &&
    await graph.getByRole("img", { name: `diciembre ${pastYear}: 0 registrados, 1 cerrados, 0 incompletos CFE` }).count() === 1);
  ok("los meses vacíos y la tabla equivalente incluyen los ceros",
    await graph.getByRole("img", { name: `abril ${pastYear}: 0 registrados, 0 cerrados, 0 incompletos CFE` }).count() === 1 &&
    (await graph.locator("tbody tr").count()) === 36 &&
    (await graph.locator("tbody tr").filter({ hasText: `${pastYear} abril` }).innerText()).includes("0"));
  const marchText = await graph.locator(`[data-bar-id="${pastYear}-3"]`).innerText();
  ok("cada barra muestra sus cantidades sin depender del color",
    ["R:1", "C:0", "I:1"].every((value) => marchText.includes(value)) &&
    (await graph.innerText()).includes("Incompletos CFE (I)"));
  await graph.getByLabel("Año de la gráfica").selectOption(String(pastYear));
  await managerPage.waitForTimeout(100);
  const januaryVisible = await isWithinScroll(graph.locator(`[data-bar-id="${pastYear}-1"]`));
  const annualText = await graph.innerText();
  const scrollable = await scroll.evaluate((element) => element.scrollWidth > element.clientWidth);
  const annualTotal = annualText.includes(`Total de ${pastYear}: 1 registrados · 1 cerrados · 2 incompletos CFE`);
  if (!januaryVisible || !annualTotal || !scrollable) console.error("Selector A13:", { januaryVisible, annualTotal, scrollable });
  ok("el selector desplaza a enero y actualiza los totales anuales", januaryVisible && annualTotal && scrollable);
  const slider = graph.getByLabel("Desplazamiento horizontal de la gráfica");
  await slider.fill("0");
  await managerPage.waitForTimeout(100);
  ok("el control visible también desplaza la línea de tiempo", await slider.isVisible() &&
    await isWithinScroll(graph.locator(`[data-bar-id="${pastYear - 1}-1"]`)));
  await managerPage.setViewportSize({ width: 390, height: 844 });
  await graph.getByLabel("Año de la gráfica").selectOption(String(pastYear - 1));
  await managerPage.waitForTimeout(100);
  const mobileVisible = await isWithinScroll(graph.locator(`[data-bar-id="${pastYear - 1}-1"]`));
  const mobileScrollable = await scroll.evaluate((element) => element.scrollWidth > element.clientWidth);
  const mobileWidth = await managerPage.evaluate(() => ({ document: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  if (!mobileVisible || !mobileScrollable || mobileWidth.document > mobileWidth.viewport) console.error("Celular A13:", { mobileVisible, mobileScrollable, mobileWidth });
  ok("en celular la gráfica se desplaza sin ensanchar la página",
    mobileVisible && mobileScrollable && mobileWidth.document <= mobileWidth.viewport);
  await managerPage.setViewportSize({ width: 1366, height: 768 });
  await graph.getByLabel("Año de la gráfica").selectOption(String(pastYear));
  await managerPage.waitForTimeout(100);
  if (process.env.CAPTURAS === "1") {
    const captureDir = path.resolve(process.env.CAPTURAS_DIR?.trim() || path.join(root, "docs", "reporte", "capturas"));
    fs.mkdirSync(captureDir, { recursive: true });
    await graph.scrollIntoViewIfNeeded();
    await managerPage.screenshot({ path: path.join(captureDir, "36-gestor-grafica-mensual.png") });
  }
  await managerContext.close();
  const routes = [
    [client, ["/portal", "/portal/formatos", "/cuenta", "/seguridad"]],
    [manager, ["/gestor", "/gestor/proyectos", "/gestor/usuarios", "/cuenta", "/seguridad"]],
    [admin, ["/admin", "/admin/usuarios", "/admin/recuperacion", "/admin/incidentes", "/admin/accesos", "/admin/integraciones", "/admin/almacenamiento", "/admin/configuracion", "/seguridad"]],
  ];
  for (const dark of [false, true]) {
    let titlesVisible = true;
    for (const [session, paths] of routes) {
      const context = await contextFor(session, dark);
      const page = await context.newPage();
      for (const route of paths) {
        const response = await page.goto(`${base}${route}`, { waitUntil: "domcontentloaded" });
        const main = page.locator("main");
        titlesVisible &&= response?.status() === 200 && await main.count() === 1 &&
          await main.evaluate((element) => getComputedStyle(element).color === "rgb(13, 31, 51)");
      }
      await context.close();
    }
    ok(`los tres perfiles usan texto legible sobre el fondo en modo ${dark ? "oscuro" : "claro"}`, titlesVisible);

    const context = await contextFor(client, dark);
    const page = await context.newPage();
    await page.goto(`${base}/portal`, { waitUntil: "domcontentloaded" });
    const title = page.getByRole("heading", { name: "Metas del programa" });
    const goalText = await title.locator("xpath=..").innerText();
    ok(`el cliente ve tres metas y la nota en modo ${dark ? "oscuro" : "claro"}`,
      await title.evaluate((element) => getComputedStyle(element).color === "rgb(13, 31, 51)") &&
      ["9", "≤ 4.5", "50%", "≥ 90%", "1 día", "< 5 min", "Son las metas del reto, no resultados de tu expediente"]
        .every((value) => goalText.includes(value)));
    await context.close();

    const authContext = await contextFor(null, dark);
    const authPage = await authContext.newPage();
    const logos = [];
    for (const route of ["/", "/registro", "/recuperar"]) {
      await authPage.goto(`${base}${route}`, { waitUntil: "networkidle" });
      const logo = authPage.getByRole("img", { name: "IDC Sistemas Eléctricos" });
      logos.push(await logo.evaluate((element) => ({ src: element.getAttribute("src"), width: element.getBoundingClientRect().width })));
      if (route === "/registro") {
        const hint = authPage.getByText("En modo local, usa al menos 12 caracteres.");
        ok(`la indicación de contraseña tiene contraste en modo ${dark ? "oscuro" : "claro"}`,
          await hint.evaluate((element) => getComputedStyle(element).color === "rgb(255, 255, 255)" &&
            getComputedStyle(element).backgroundColor === "rgb(13, 31, 51)"));
      }
    }
    ok(`registro y recuperación usan el mismo logo grande en modo ${dark ? "oscuro" : "claro"}`,
      logos.every((logo) => logo.src === logos[0].src && logo.width === logos[0].width && logo.width >= 288));
    await authContext.close();
  }
} catch (error) {
  console.error("Error en supervisor-a13-indicadores:", error instanceof Error ? error.message : "fallo desconocido");
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (server && !server.killed) server.kill();
  await new Promise((resolve) => setTimeout(resolve, 500));
  try { fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
  catch (error) {
    console.error("No se pudo limpiar la base ficticia de A13:", error);
    process.exitCode = 1;
  }
  console.log(`\nRESULTADO: ${pass} ✅ / ${fail} ❌`);
  if (failures.length) console.log(` - ${failures.join("\n - ")}`);
  if (fail) process.exitCode = 1;
}
