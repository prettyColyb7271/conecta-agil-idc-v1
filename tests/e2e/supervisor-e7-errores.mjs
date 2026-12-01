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
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-e7-"));
const puertoNormal = 3223;
const puertoError = 3224;
const baseNormal = `http://localhost:${puertoNormal}`;
const baseError = `http://localhost:${puertoError}`;
const env = {
  ...process.env, APP_MODE: "local", NEXT_PUBLIC_MODO: "local", LOCAL_DATA_DIR: temp,
  MFA_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"),
  EMAIL_TRANSPORT: "file", RESEND_API_KEY: "", ZOHO_TRANSPORT: "file",
  ZOHO_CLIENT_ID: "", ZOHO_CLIENT_SECRET: "", ZOHO_REFRESH_TOKEN: "", ZOHO_PORTAL_ID: "", ZOHO_PROJECT_ID: "",
  E2E_PROBAR_ERRORES: "",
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
};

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
  throw new Error(`Servidor E7 en ${port} no respondió: ${salida.slice(-3000)}`);
}

async function contexto(rol, viewport = { width: 1366, height: 900 }) {
  const context = await browser.newContext({ viewport });
  if (rol) await context.addCookies([{ name: "conecta-session", value: tokens[rol], url: baseNormal }, { name: "conecta-session", value: tokens[rol], url: baseError }]);
  return context;
}

try {
  for (const script of ["db-migrate.ts", "db-seed.ts"]) execFileSync(process.execPath, [tsx, path.join(root, "scripts", script)], { cwd: root, env, stdio: "ignore" });
  database = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  const ahora = new Date().toISOString();
  const expira = new Date(Date.now() + 3_600_000).toISOString();
  for (const [clave, [correo]] of Object.entries(usuarios)) {
    const usuario = database.prepare("SELECT id FROM users WHERE email = ?").get(correo);
    tokens[clave] = crypto.randomBytes(32).toString("hex");
    database.prepare("INSERT INTO sessions (id, user_id, session_token_hash, expires_at, created_at, last_seen_at, mfa_recent_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(`sesion-e7-${clave}`, usuario.id, crypto.createHash("sha256").update(tokens[clave]).digest("hex"), expira, ahora, ahora, ahora);
  }
  database.close();
  database = null;

  await levantar(puertoNormal, {});
  await levantar(puertoError, { E2E_PROBAR_ERRORES: "1" });
  browser = await chromium.launch({ channel: "msedge", headless: true });

  // 1. 404 propio en español, con estado 404, título y botón a "/".
  for (const [rol, ruta] of [[null, "/no-existe"], ["gestor", "/gestor/no-existe"], ["cliente", "/portal/x/y"]]) {
    const ctx = await contexto(rol);
    const page = await ctx.newPage();
    const respuesta = await page.goto(`${baseNormal}${ruta}`, { waitUntil: "load" });
    const cuerpo = await page.locator("body").innerText();
    check(`${ruta}: responde 404`, respuesta?.status() === 404);
    check(`${ruta}: muestra «No encontramos esta página» y el texto de ayuda`, cuerpo.includes("No encontramos esta página") && cuerpo.includes("La dirección no existe o ya no está disponible."));
    check(`${ruta}: no aparece el texto en inglés de Next`, !/could not be found|This page/i.test(cuerpo));
    check(`${ruta}: el título es «Página no encontrada · Conecta Ágil»`, (await page.title()) === "Página no encontrada · Conecta Ágil");
    const boton = page.getByRole("link", { name: "Volver al inicio", exact: true }).last();
    check(`${ruta}: «Volver al inicio» lleva a /`, new URL(await boton.evaluate((a) => a.href)).pathname === "/");
    await ctx.close();
  }

  // 2. Marco: logo, barra #0d1f33 sin iconos, panel de 560 px como máximo sobre #dbe8f5.
  {
    const ctx = await contexto(null);
    const page = await ctx.newPage();
    await page.goto(`${baseNormal}/no-existe`, { waitUntil: "load" });
    const marco = await page.evaluate(() => ({
      barra: getComputedStyle(document.querySelector("header")).backgroundColor,
      fondo: getComputedStyle(document.querySelector("header").parentElement).backgroundColor,
      logo: document.querySelector("header img")?.getAttribute("alt"),
      botonesBarra: document.querySelectorAll("header button").length,
      ancho: document.querySelector("section").getBoundingClientRect().width,
      cabecera: getComputedStyle(document.querySelector("section > h2")).backgroundColor,
    }));
    check("Marco: barra #0d1f33 con el logo y sin botones; fondo #dbe8f5", marco.barra === "rgb(13, 31, 51)" && marco.fondo === "rgb(219, 232, 245)" && marco.logo === "IDC Sistemas Eléctricos" && marco.botonesBarra === 0);
    check("Marco: Panel de 560 px como máximo con cabecera #5885b1", marco.ancho <= 560 && marco.ancho > 400 && marco.cabecera === "rgb(88, 133, 177)");
    await ctx.close();
  }

  // 3. Las rutas /api siguen respondiendo JSON.
  for (const metodo of ["GET", "POST"]) {
    const respuesta = await fetch(`${baseNormal}/api/no-existe`, { method: metodo, headers: { origin: baseNormal } });
    const texto = await respuesta.text();
    check(`/api/no-existe (${metodo}): 404 con JSON, nunca HTML`, respuesta.status === 404 && (respuesta.headers.get("content-type") ?? "").includes("application/json") && !texto.includes("<html"));
  }
  check("/api/health sigue funcionando", (await fetch(`${baseNormal}/api/health`)).ok);

  // 4. Error 500 controlado.
  {
    const ctx = await contexto(null);
    const page = await ctx.newPage();
    await page.goto(`${baseError}/prueba-error`, { waitUntil: "load" });
    const cuerpo = await page.locator("body").innerText();
    check("/prueba-error con la variable: «Algo salió mal» con los dos botones",
      cuerpo.includes("Algo salió mal") && await page.getByRole("button", { name: "Intentar de nuevo" }).isVisible() && await page.getByRole("link", { name: "Volver al inicio", exact: true }).last().isVisible());
    check("El texto del error lanzado y la pila no aparecen", !cuerpo.includes("Detalle interno ficticio") && !/\bat \w+.*\(|\.tsx?:\d+/.test(cuerpo) && !cuerpo.includes("prueba-error/page"));
    check("El texto de ayuda en español está completo", cuerpo.includes("Tus datos no se perdieron. Intenta de nuevo; si sigue pasando, avisa a tu Gestor IDC."));
    const referencia = cuerpo.match(/Código de referencia: (\S+)/);
    check("Si hay digest se muestra como «Código de referencia»", Boolean(referencia));
    await page.getByRole("link", { name: "Volver al inicio", exact: true }).last().click();
    await page.waitForURL(`${baseError}/`);
    check("«Volver al inicio» funciona desde el error", new URL(page.url()).pathname === "/");
    await ctx.close();
  }

  // 5. Sin la variable, /prueba-error es un 404 más.
  {
    const respuesta = await fetch(`${baseNormal}/prueba-error`);
    const texto = await respuesta.text();
    check("Sin E2E_PROBAR_ERRORES, /prueba-error da 404 en español", respuesta.status === 404 && texto.includes("No encontramos esta página"));
  }

  // 6. Celular sin scroll horizontal.
  for (const [url, etiqueta] of [[`${baseNormal}/no-existe`, "404"], [`${baseError}/prueba-error`, "error"]]) {
    const ctx = await contexto(null, { width: 390, height: 844 });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: "load" });
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`A 390 × 844, la página ${etiqueta} no tiene scroll horizontal`, desborde <= 0);
    await ctx.close();
  }

  // 7. Diseño protegido intacto.
  const diff = execFileSync("git", ["diff", "c01d6eb", "9de91c3", "--", "app/globals.css", "app/layout.tsx", "components/AuthShell.tsx", "components/ui.tsx", "components/AppShell.tsx"], { cwd: root, encoding: "utf8" });
  check("git diff c01d6eb 9de91c3 (código de E7) de globals.css, layout.tsx, AuthShell, ui y AppShell está vacío", diff.trim() === "");

  if (process.env.CAPTURAS === "1") {
    const salida = path.resolve(process.env.CAPTURAS_DIR ?? path.join(root, "docs", "reporte", "capturas"));
    fs.mkdirSync(salida, { recursive: true });
    let ctx = await contexto(null);
    let page = await ctx.newPage();
    await page.goto(`${baseNormal}/no-existe`, { waitUntil: "load" });
    await page.screenshot({ path: path.join(salida, "57-e7-no-encontrada-escritorio.png") });
    await ctx.close();
    ctx = await contexto(null, { width: 390, height: 844 });
    page = await ctx.newPage();
    await page.goto(`${baseError}/prueba-error`, { waitUntil: "load" });
    await page.getByText("Algo salió mal").first().waitFor();
    await page.screenshot({ path: path.join(salida, "58-e7-algo-salio-mal-movil.png") });
    await ctx.close();
    check("Se generaron las capturas E7 57 y 58", ["57-e7-no-encontrada-escritorio", "58-e7-algo-salio-mal-movil"].every((n) => fs.existsSync(path.join(salida, `${n}.png`))));
  }
} catch (error) {
  failed += 1;
  console.error("  ❌ Error en la suite E7:", error);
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
