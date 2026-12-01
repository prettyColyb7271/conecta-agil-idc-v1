import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(process.argv[2] ?? process.cwd());
if (fs.existsSync(path.join(root, ".env.local"))) throw new Error("La prueba requiere una copia aislada sin .env.local.");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-i1-"));
const puerto = 3229;
const base = `http://localhost:${puerto}`;
const env = {
  ...process.env, APP_MODE: "local", NEXT_PUBLIC_MODO: "local", LOCAL_DATA_DIR: temp,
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

function check(label, condition) {
  if (condition) passed += 1;
  else failed += 1;
  console.log(`  ${condition ? "✅" : "❌"} ${label}`);
}

function claves(objeto, prefijo = "") {
  return Object.entries(objeto).flatMap(([clave, valor]) => typeof valor === "object" && valor !== null ? claves(valor, `${prefijo}${clave}.`) : [`${prefijo}${clave}`]);
}
function valores(objeto) {
  return Object.values(objeto).flatMap((valor) => typeof valor === "object" && valor !== null ? valores(valor) : [valor]);
}
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });

try {
  // 1. Diccionarios: mismas claves, sin valores vacíos y con el glosario obligatorio.
  const { es } = await import(pathToFileURL(path.join(root, "lib", "i18n", "es.ts")).href);
  const { en } = await import(pathToFileURL(path.join(root, "lib", "i18n", "en.ts")).href);
  check("es y en tienen exactamente las mismas claves", JSON.stringify(claves(es).sort()) === JSON.stringify(claves(en).sort()) && claves(es).length > 40);
  check("Ningún valor de es o en está vacío", valores(es).concat(valores(en)).every((valor) => typeof valor === "string" && valor.trim().length > 0));
  check("Glosario: Case, Case number, IDC Case Manager, Business days, Overdue gates, CFE forms, Resolution letter", en.glosario.expediente === "Case" && en.glosario.folio === "Case number" && en.glosario.gestor === "IDC Case Manager" && en.glosario.diasHabiles === "Business days" && en.glosario.gatesVencidos === "Overdue gates" && en.glosario.formatosCfe === "CFE forms" && en.glosario.oficioResolutivo === "Resolution letter");
  check("Glosario: semáforo On time / At risk / Overdue y requisitos Flagged / Approved", en.semaforo.enTiempo === "On time" && en.semaforo.conRiesgo === "At risk" && en.semaforo.atrasado === "Overdue" && en.requisito.observado === "Flagged" && en.requisito.validado === "Approved");
  check("Glosario: Mi cuenta / Mi seguridad / Cerrar sesión / FAQ / Write to us", en.comun.miCuenta === "My account" && en.comun.miSeguridad === "My security" && en.comun.cerrarSesion === "Sign out" && en.barra.preguntasFrecuentes === "FAQ" && en.barra.escribenos === "Write to us");
  const etapas = fs.readFileSync(path.join(root, "lib", "etapas.ts"), "utf8");
  const codigos = [...etapas.matchAll(/code: "(G\d)"/g)].map((m) => m[1]);
  check("Los 8 nombres de Gate se traducen por código (G0–G7) y coinciden con etapas.ts en español", codigos.length === 8 && codigos.every((codigo) => es.gates[codigo] && en.gates[codigo] && etapas.includes(`nombre: "${es.gates[codigo]}"`)));

  // 2. Fechas y normalización, con el código real (vía tsx).
  const salida = execFileSync(process.execPath, [tsx, "-e", `
    import { formatoFechaLarga, formatoFechaCorta, normalizarIdioma } from "./lib/i18n/index.ts";
    const d = new Date("2026-11-30T18:54:00-07:00");
    console.log(JSON.stringify({ en: formatoFechaLarga(d, "en"), es: formatoFechaLarga(d, "es"), cortaEn: formatoFechaCorta(d, "en"), cortaEs: formatoFechaCorta(d, "es"), n: [normalizarIdioma("en"), normalizarIdioma("fr"), normalizarIdioma(undefined), normalizarIdioma("EN")] }));
  `], { cwd: root, encoding: "utf8" });
  const fechas = JSON.parse(salida.trim().split("\n").pop());
  check("Fecha larga en inglés, en hora de Hermosillo: Monday, November 30, 2026 at 6:54 PM", /^Monday, November 30, 2026 at 6:54\sPM$/.test(fechas.en));
  check("Fecha larga en español, en hora de Hermosillo", /^lunes, 30 de noviembre de 2026 a las 6:54\sp\.\s?m\.$/i.test(fechas.es));
  check("Fecha corta: 11/30/2026 en inglés y 30/11/2026 en español", fechas.cortaEn === "11/30/2026" && fechas.cortaEs === "30/11/2026");
  check("Un idioma desconocido, vacío o en mayúsculas cae en español", fechas.n.join() === "en,es,es,es");

  // 3. Servidor y navegador.
  for (const script of ["db-migrate.ts", "db-seed.ts"]) execFileSync(process.execPath, [tsx, path.join(root, "scripts", script)], { cwd: root, env, stdio: "ignore" });
  await new Promise((resolve, reject) => {
    const sonda = net.createServer();
    sonda.once("error", () => reject(new Error(`Puerto de prueba ${puerto} no disponible.`)));
    sonda.listen(puerto, "::", () => sonda.close(resolve));
  });
  let registro = "";
  servidor = spawn(process.execPath, [nextBin, "start", "-p", String(puerto)], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  servidor.stdout.on("data", (c) => { registro += c.toString(); });
  servidor.stderr.on("data", (c) => { registro += c.toString(); });
  let listo = false;
  for (let i = 0; i < 100 && servidor.exitCode === null && !listo; i += 1) {
    try { listo = (await fetch(`${base}/api/health`)).ok; } catch {}
    if (!listo) await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!listo) throw new Error(`Servidor I1 no respondió: ${registro.slice(-2000)}`);

  const lang = async (cookie) => {
    const html = await (await fetch(`${base}/`, { headers: cookie ? { cookie } : {}, redirect: "manual" })).text();
    return /<html[^>]*lang="(\w+)"/.exec(html)?.[1];
  };
  check("Sin cookie, el HTML del servidor trae lang=\"es\"", await lang() === "es");
  check("Con la cookie conecta-idioma=en, el HTML del servidor ya trae lang=\"en\" (sin esperar al navegador)", await lang("conecta-idioma=en") === "en");
  check("Con una cookie inválida, el HTML cae en lang=\"es\"", await lang("conecta-idioma=fr") === "es");

  browser = await chromium.launch({ channel: "msedge", headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${base}/`, { waitUntil: "load" });
  check("Por defecto la app abre en español y con <html lang=\"es\">", await page.locator("html").getAttribute("lang") === "es" && (await page.locator("body").innerText()).includes("INICIO SESIÓN"));
  await page.getByRole("button", { name: "Configuración" }).click();
  await page.locator("select").selectOption("en");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.waitForTimeout(300);
  const cookies = await ctx.cookies(base);
  const cookie = cookies.find((c) => c.name === "conecta-idioma");
  const prefs = JSON.parse(await page.evaluate(() => localStorage.getItem("conecta-prefs")));
  check("Al guardar English en el login: cookie conecta-idioma=en (Path=/, SameSite=Lax, un año, no HttpOnly) y conecta-prefs.lang = \"en\"",
    cookie?.value === "en" && cookie.path === "/" && cookie.sameSite === "Lax" && cookie.httpOnly === false && cookie.expires - Date.now() / 1000 > 300 * 86400 && prefs.lang === "en");
  check("El modo del login (dark) no cambió al guardar el idioma", typeof prefs.dark === "boolean");
  const htmlRecargado = await (await ctx.request.get(`${base}/`)).text();
  check("Al recargar, la respuesta del servidor ya viene con lang=\"en\"", /<html[^>]*lang="en"/.test(htmlRecargado));
  await page.reload({ waitUntil: "load" });
  check("El login se ve en inglés tras recargar (SIGN IN)", await page.locator("html").getAttribute("lang") === "en" && (await page.locator("body").innerText()).includes("SIGN IN"));
  await page.getByRole("button", { name: "Settings" }).click();
  await page.locator("select").selectOption("es");
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForTimeout(300);
  check("Volver a Español desde el login actualiza también la cookie", (await ctx.cookies(base)).find((c) => c.name === "conecta-idioma")?.value === "es");
  check("En esta parte (I1a) todavía no existe el botón EN/ES de la barra", await page.getByRole("button", { name: /Cambiar a inglés|Switch to Spanish/ }).count() === 0);
  await ctx.close();

  // 4. Cambios permitidos y diseño intacto.
  check("globals.css y ui.tsx no cambian respecto de c01d6eb, ni AuthShell.tsx respecto de S1 + S2 (55c69e4, que montó el pie)", git("diff", "c01d6eb", "--stat", "--", "app/globals.css", "components/ui.tsx").trim() === "" && git("diff", "55c69e4", "--stat", "--", "components/AuthShell.tsx").trim() === "");
  const prefsDiff = git("diff", "c01d6eb", "--", "components/prefs.tsx").split("\n").filter((l) => /^[+-][^+-]/.test(l));
  check("prefs.tsx: solo se agrega la cookie en apply()", prefsDiff.length > 0 && prefsDiff.every((l) => l.startsWith("+") && /cookie|try|catch/.test(l)));
  const layoutDiff = git("diff", "c01d6eb", "--", "app/layout.tsx").split("\n").filter((l) => /^[+-][^+-]/.test(l));
  check("layout.tsx: solo cambia el idioma de <html> (lang desde la cookie)", layoutDiff.some((l) => l.includes("lang={idioma}")) && layoutDiff.every((l) => /idioma|getIdioma|instant|RootLayout|lang=|^[+-]\s*$|^[+-]\s*\)?;?$/.test(l)));
} catch (error) {
  failed += 1;
  console.log(`  ❌ Error en la suite I1: ${error?.stack ?? error}`);
} finally {
  await browser?.close().catch(() => {});
  if (servidor && servidor.exitCode === null) servidor.kill();
  await new Promise((resolve) => setTimeout(resolve, 500));
  fs.rmSync(temp, { recursive: true, force: true });
}
console.log(`RESULTADO: ${passed} ✅ / ${failed} ❌`);
process.exit(failed ? 1 : 0);
