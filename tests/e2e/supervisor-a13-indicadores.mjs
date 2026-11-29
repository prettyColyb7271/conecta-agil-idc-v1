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

  browser = await chromium.launch({ channel: "msedge", headless: true });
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
