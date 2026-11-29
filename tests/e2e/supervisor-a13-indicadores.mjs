import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

  const client = await login("cliente.demo@example.invalid", seeded.password);
  const manager = await login("coordinador.demo@example.invalid", seeded.password);
  const admin = await login("seguridad.demo@example.invalid", seeded.password);
  const setup = await admin.post("/api/auth/mfa", { action: "begin" });
  if (setup.status !== 200 || typeof setup.json.secret !== "string") throw new Error("No se pudo preparar MFA ficticio.");
  const confirm = await admin.post("/api/auth/mfa", { action: "confirm", code: totp(setup.json.secret) });
  if (confirm.status !== 200) throw new Error("No se pudo confirmar MFA ficticio.");

  browser = await chromium.launch({ channel: "msedge", headless: true });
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
