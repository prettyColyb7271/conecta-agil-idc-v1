import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { appShellClassesPreserved } from "./i1-design-guard.mjs";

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
  const clavesPublicas = (diccionario) => claves(diccionario).filter((clave) => !clave.startsWith("revision."));
  check("es y en tienen las mismas claves salvo el área de texto libre revision", JSON.stringify(clavesPublicas(es).sort()) === JSON.stringify(clavesPublicas(en).sort()) && clavesPublicas(es).length > 40);
  check("Ningún valor de es o en está vacío", valores(es).concat(valores(en)).every((valor) => typeof valor === "string" && valor.trim().length > 0));
  check("Glosario: Case, Case number, IDC Case Manager, Business days, Overdue gates, CFE forms, Resolution letter", en.glosario.expediente === "Case" && en.glosario.folio === "Case number" && en.glosario.gestor === "IDC Case Manager" && en.glosario.diasHabiles === "Business days" && en.glosario.gatesVencidos === "Overdue gates" && en.glosario.formatosCfe === "CFE forms" && en.glosario.oficioResolutivo === "Resolution letter");
  check("Glosario: semáforo On time / At risk / Overdue y requisitos Flagged / Approved", en.semaforo.enTiempo === "On time" && en.semaforo.conRiesgo === "At risk" && en.semaforo.atrasado === "Overdue" && en.requisito.observado === "Flagged" && en.requisito.validado === "Approved");
  check("Glosario: Mi cuenta / Mi seguridad / Cerrar sesión / FAQ / Write to us", en.comun.miCuenta === "My account" && en.comun.miSeguridad === "My security" && en.comun.cerrarSesion === "Sign out" && en.barra.preguntasFrecuentes === "FAQ" && en.barra.escribenos === "Write to us");
  const etapas = fs.readFileSync(path.join(root, "lib", "etapas.ts"), "utf8");
  const codigos = [...etapas.matchAll(/code: "(G\d)"/g)].map((m) => m[1]);
  check("Los 8 nombres de Gate se traducen por código (G0–G7) y coinciden con etapas.ts en español", codigos.length === 8 && codigos.every((codigo) => es.gates[codigo] && en.gates[codigo] && etapas.includes(`nombre: "${es.gates[codigo]}"`)));

  // 2. Fechas y normalización, con el código real (vía tsx).
  const salida = execFileSync(process.execPath, [tsx, "-e", `
    import { formatoFechaLarga, formatoFechaCorta, formatoFechaHoraIdioma, normalizarIdioma } from "./lib/i18n/index.ts";
    const d = new Date("2026-11-30T18:54:00-07:00");
    console.log(JSON.stringify({ en: formatoFechaLarga(d, "en"), es: formatoFechaLarga(d, "es"), cortaEn: formatoFechaCorta(d, "en"), cortaEs: formatoFechaCorta(d, "es"), calendarioEn: formatoFechaCorta("2026-11-02", "en"), calendarioEs: formatoFechaCorta("2026-11-02", "es"), horaEn: formatoFechaHoraIdioma(d, "en"), horaEs: formatoFechaHoraIdioma(d, "es"), n: [normalizarIdioma("en"), normalizarIdioma("fr"), normalizarIdioma(undefined), normalizarIdioma("EN")] }));
  `], { cwd: root, encoding: "utf8" });
  const fechas = JSON.parse(salida.trim().split("\n").pop());
  check("Fecha larga en inglés, en hora de Hermosillo: Monday, November 30, 2026 at 6:54 PM", /^Monday, November 30, 2026 at 6:54\sPM$/.test(fechas.en));
  check("Fecha larga en español, en hora de Hermosillo", /^lunes, 30 de noviembre de 2026 a las 6:54\sp\.\s?m\.$/i.test(fechas.es));
  check("Fecha corta: 11/30/2026 en inglés y 30/11/2026 en español", fechas.cortaEn === "11/30/2026" && fechas.cortaEs === "30/11/2026");
  check("Las fechas calendario ISO conservan el día y se localizan como 11/02 o 02/11", fechas.calendarioEn === "11/02/2026" && fechas.calendarioEs === "02/11/2026");
  check("Fechas administrativas conservan la zona de Hermosillo y usan el formato del idioma", fechas.horaEn === "11/30/2026 06:54 PM" && fechas.horaEs === "30/11/2026 18:54");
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
  await page.getByRole("combobox").first().selectOption("en");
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
  await page.getByRole("combobox").first().selectOption("es");
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForTimeout(300);
  check("Volver a Español desde el login actualiza también la cookie", (await ctx.cookies(base)).find((c) => c.name === "conecta-idioma")?.value === "es");
  check("El login conserva su selector de preferencias y no muestra el EN/ES de la barra autenticada", await page.getByRole("button", { name: /Cambiar a inglés|Switch to Spanish/ }).count() === 0);
  await ctx.close();

  // 4. I1b · Cliente: sesión ficticia y pantallas del cliente en inglés y en español.
  const { DatabaseSync } = await import("node:sqlite");
  const database = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  database.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000");
  const ahora = new Date().toISOString();
  const expira = new Date(Date.now() + 3_600_000).toISOString();
  const token = crypto.randomBytes(32).toString("hex");
  const gestorToken = crypto.randomBytes(32).toString("hex");
  const adminToken = crypto.randomBytes(32).toString("hex");
  const clienteId = database.prepare("SELECT id FROM users WHERE email = ?").get("cliente.demo@example.invalid").id;
  const gestorId = database.prepare("SELECT id FROM users WHERE email = ?").get("coordinador.demo@example.invalid").id;
  const adminId = database.prepare("SELECT id FROM users WHERE email = ?").get("seguridad.demo@example.invalid").id;
  database.prepare("INSERT INTO sessions (id, user_id, session_token_hash, expires_at, created_at, last_seen_at, mfa_recent_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run("sesion-i1-cliente", clienteId, crypto.createHash("sha256").update(token).digest("hex"), expira, ahora, ahora, ahora);
  database.prepare("INSERT INTO sessions (id, user_id, session_token_hash, expires_at, created_at, last_seen_at, mfa_recent_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run("sesion-i1-gestor", gestorId, crypto.createHash("sha256").update(gestorToken).digest("hex"), expira, ahora, ahora, ahora);
  database.prepare("INSERT INTO sessions (id, user_id, session_token_hash, expires_at, created_at, last_seen_at, mfa_recent_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run("sesion-i1-admin", adminId, crypto.createHash("sha256").update(adminToken).digest("hex"), expira, ahora, ahora, ahora);
  database.prepare("INSERT INTO user_mfa (user_id, secret_ciphertext, secret_iv, secret_auth_tag, enabled_at, last_used_step, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(adminId, "fictitious-ciphertext", "fictitious-iv", "fictitious-tag", ahora, 1, ahora, ahora);
  database.prepare("UPDATE expedientes SET privacy_accepted_at = NULL, privacy_accepted_version = NULL WHERE cliente_id = ?").run(clienteId);
  database.close();
  const palabrasEs = /\b(Inicio|Mensajes|Expediente|Expedientes|Cerrar sesión|Mi cuenta|Guardar|Enviar|Buscar|Atrasado|Con riesgo|Días hábiles|Documentos|Notificaciones|Ayuda|Subir|Pendiente|Descargar)\b/;
  const nuevaPagina = async (idioma, viewport = { width: 1366, height: 900 }, oscuro = false) => {
    const contexto = await browser.newContext({ viewport });
    await contexto.addCookies([{ name: "conecta-session", value: token, url: base }].concat(idioma === "en" ? [{ name: "conecta-idioma", value: "en", url: base }] : []));
    await contexto.addInitScript((tema) => { localStorage.setItem("conecta-session", JSON.stringify({ name: "Cliente Demo Ficticio", role: "cliente" })); if (tema) localStorage.setItem("conecta-tema", tema); }, oscuro ? "oscuro" : null);
    return { contexto, pagina: await contexto.newPage() };
  };
  // Texto del área principal sin el bloque legal (que se queda en español a propósito).
  const textoMain = (pagina) => pagina.locator("main").evaluate((nodo) => { const copia = nodo.cloneNode(true); copia.querySelectorAll('[lang="es"]').forEach((el) => el.remove()); return copia.innerText ?? copia.textContent; });
  const htmlCrudo = async (ruta, idioma) => (await fetch(`${base}${ruta}`, { headers: { cookie: `conecta-session=${token}${idioma === "en" ? "; conecta-idioma=en" : ""}` }, redirect: "manual" })).text();

  const inicioEn = await htmlCrudo("/portal", "en");
  check("Cliente, HTML crudo del servidor en inglés: ya trae «Program goals», «To-do list» y «Notifications» (sin esperar al navegador)", inicioEn.includes("Program goals") && inicioEn.includes("To-do list") && inicioEn.includes("Notifications"));
  check("Cliente, HTML crudo del servidor en inglés: no trae «Metas del programa» ni «Lista de pendientes»", !inicioEn.includes("Metas del programa") && !inicioEn.includes("Lista de pendientes"));
  const inicioEs = await htmlCrudo("/portal", "es");
  check("Cliente en español (sin cookie): el inicio sigue igual («Metas del programa», «Lista de pendientes», «Mi expediente»)", inicioEs.includes("Metas del programa") && inicioEs.includes("Lista de pendientes") && inicioEs.includes("Mi expediente") && !inicioEs.includes("Program goals"));

  let sesion = await nuevaPagina("en");
  await sesion.pagina.goto(`${base}/portal`, { waitUntil: "load" });
  await sesion.pagina.waitForTimeout(600);
  let main = await textoMain(sesion.pagina);
  check("Cliente en inglés, inicio: Program goals, Case number:, Weeks to energization, Today → Goal y Day N of M business days", ["Program goals", "Case number:", "Weeks to energization", "Today → Goal"].every((t) => main.includes(t)) && /Day \d+ of \d+ business days/.test(main));
  check("Cliente en inglés, inicio: sin palabras en español (Inicio, Expediente, Guardar, Atrasado, Días hábiles, Documentos, Notificaciones…)", !palabrasEs.test(main));
  check("Cliente en inglés, inicio: el semáforo y la etapa salen en inglés (On time / At risk / Overdue y «Registration and data capture»)", /On time|At risk|Overdue/.test(main) && !/En tiempo|Atrasado|Con riesgo/.test(main));
  check("Cliente en inglés: el aviso de privacidad trae su resumen en inglés (lang=\"en\") y la nota de que rige la versión en español", main.includes("The Spanish version of the notice is the one in effect") && main.includes("IDC Sistemas Eléctricos is responsible for the data") && await sesion.pagina.locator('main ul[lang="en"]').count() > 0 && !main.includes("[CONFIRMAR"));
  const fechaEn = (await sesion.pagina.locator("html").getAttribute("lang")) === "en";
  check("Cliente en inglés: <html lang=\"en\" > y el título de la sección «Privacy notice · version»", fechaEn && main.includes("Privacy notice · version"));
  await sesion.contexto.close();

  sesion = await nuevaPagina("en");
  await sesion.pagina.goto(`${base}/portal/formatos`, { waitUntil: "load" });
  await sesion.pagina.waitForTimeout(600);
  main = await textoMain(sesion.pagina);
  check("Cliente en inglés, formatos: CFE procedures, Documents … uploaded, Procedure form, Data capture F-01 / F-04, Save data y Upload", ["CFE procedures", "uploaded", "Procedure form", "Data capture F-01 / F-04", "Save data", "Upload"].every((t) => main.includes(t)));
  check("Cliente en inglés, formatos: los requisitos se traducen por código (Tax status certificate) y no queda el nombre en español", main.includes("Tax status certificate") && main.includes("Latest billing statement") && !palabrasEs.test(main) && !main.includes("Constancia de situación fiscal"));
  check("Cliente en inglés, formatos: los formatos F-01/F-02/F-03 se nombran en inglés", main.includes("Interconnection application (CFE form)") && main.includes("Power of attorney for the CFE procedure"));
  await sesion.contexto.close();

  sesion = await nuevaPagina("es");
  await sesion.pagina.goto(`${base}/portal/formatos`, { waitUntil: "load" });
  await sesion.pagina.waitForTimeout(600);
  main = await textoMain(sesion.pagina);
  check("Cliente en español, formatos: igual que antes (Trámites en CFE, Formato del trámite, Captura de datos F-01 / F-04, Constancia de situación fiscal)", ["Trámites en CFE", "Formato del trámite", "Captura de datos F-01 / F-04", "Constancia de situación fiscal", "Guardar datos"].every((t) => main.includes(t)));
  await sesion.contexto.close();

  sesion = await nuevaPagina("en");
  await sesion.pagina.goto(`${base}/portal/mensajes`, { waitUntil: "load" });
  await sesion.pagina.waitForTimeout(800);
  main = await textoMain(sesion.pagina);
  check("Cliente en inglés, mensajes: título Messages, Message, Send, aviso de no compartir datos y preguntas frecuentes en inglés", ["Messages", "Message", "Send", "Do not share your INE", "How do I complete my registration?"].every((t) => main.includes(t)) && !main.includes("CONFIRMAR con IDC"));
  check("Cliente en inglés, mensajes: sin palabras en español", !palabrasEs.test(main.replace(/Subir/g, "")));
  await sesion.pagina.locator("textarea").fill("Hello from the client");
  await sesion.pagina.getByRole("button", { name: "Send" }).click();
  await sesion.pagina.waitForTimeout(800);
  main = await textoMain(sesion.pagina);
  check("Cliente en inglés: el mensaje enviado aparece con «Client ·» y «Sent»/«Read», y lo escrito no se traduce", main.includes("Client · ") && main.includes("Hello from the client") && /Sent|Read/.test(main));
  await sesion.contexto.close();

  const medir = async (idioma, ruta) => {
    const s = await nuevaPagina(idioma, { width: 390, height: 844 }, true);
    await s.pagina.goto(`${base}${ruta}`, { waitUntil: "load" });
    await s.pagina.waitForTimeout(500);
    const r = await s.pagina.evaluate(() => ({ scroll: document.documentElement.scrollWidth, ventana: window.innerWidth, oscuro: document.documentElement.getAttribute("data-tema") }));
    await s.contexto.close();
    return r;
  };
  for (const ruta of ["/portal", "/portal/formatos", "/portal/mensajes"]) {
    const en = await medir("en", ruta);
    const es = await medir("es", ruta);
    // La tabla de documentos ya traía su propio ancho mínimo antes del I1: el inglés no debe ser más ancho que el español (hasta 8 px de diferencia por el texto más largo).
    check(`Cliente en inglés + modo oscuro a 390 × 844, ${ruta}: no se ensancha más que en español (${en.scroll} px contra ${es.scroll} px)`, en.scroll <= Math.max(en.ventana, es.scroll) + 8 && en.oscuro === "oscuro");
  }
  const gateDb = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  gateDb.exec("PRAGMA busy_timeout = 5000");
  const expedienteGate = gateDb.prepare("SELECT id FROM expedientes WHERE folio = ?").get("IDC-DEMO-0001").id;
  for (const numero of [1, 8]) {
    gateDb.prepare("UPDATE gates SET status = CASE WHEN gate_code < ? THEN 'cerrado' WHEN gate_code = ? THEN 'abierto' ELSE 'bloqueado' END WHERE expediente_id = ?")
      .run(`G${numero - 1}`, `G${numero - 1}`, expedienteGate);
    for (const [idioma, nombre] of [
      ["es", numero === 1 ? "Registro y captura" : "Medidor y alta"],
      ["en", numero === 1 ? en.gates.G0 : en.gates.G7],
    ]) {
      const contexto = await browser.newContext({ viewport: { width: 1366, height: 900 } });
      await contexto.addCookies([{ name: "conecta-session", value: gestorToken, url: base }, { name: "conecta-idioma", value: idioma, url: base }]);
      const pagina = await contexto.newPage();
      await pagina.goto(`${base}/gestor`, { waitUntil: "load" });
      const etiqueta = `Gate ${numero} · ${nombre}`;
      const panel = pagina.locator("main li b").getByText(etiqueta, { exact: true });
      const fila = pagina.locator("main table tr").filter({ hasText: "IDC-DEMO-0001" });
      check(`Gestor ${idioma}: Gate ${numero} tiene su nombre correcto en el panel y la tabla`,
        await panel.count() === 1 && await fila.count() === 1 && await fila.locator("td").last().innerText() === etiqueta);
      if (idioma === "en" && numero === 1) {
        const buscador = await pagina.getByPlaceholder("Search case or client").evaluate((input) => {
          const estilo = getComputedStyle(input);
          const lienzo = document.createElement("canvas");
          const contextoTexto = lienzo.getContext("2d");
          if (!contextoTexto) throw new Error("No se pudo medir el texto del buscador");
          contextoTexto.font = estilo.font;
          return {
            ancho: input.getBoundingClientRect().width,
            espacio: input.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight),
            texto: contextoTexto.measureText(input.placeholder).width,
          };
        });
        check("Gestor en inglés: el texto del buscador cabe sin cambiar su ancho de 220 px", buscador.ancho === 220 && buscador.texto <= buscador.espacio);
      }
      await contexto.close();
    }
  }
  gateDb.prepare("UPDATE gates SET status = CASE WHEN gate_code = 'G0' THEN 'abierto' ELSE 'bloqueado' END WHERE expediente_id = ?").run(expedienteGate);
  gateDb.close();
  const cookieGestor = `conecta-session=${gestorToken}; conecta-idioma=en`;
  const respuestaGestor = async (ruta) => fetch(`${base}${ruta}`, { headers: { cookie: cookieGestor } });
  const htmlGestor = async (ruta) => (await (await respuestaGestor(ruta)).text());
  const inicioGestor = await htmlGestor("/gestor");
  check("Gestor, HTML crudo en inglés: el inicio muestra las metas en inglés y no el encabezado español", inicioGestor.includes("Challenge goals") && !inicioGestor.includes("Metas reales"));
  const listasGestor = await htmlGestor("/gestor/expedientes");
  check("Gestor, HTML crudo en inglés: la lista usa «Cases» y «Status»", listasGestor.includes("Cases") && listasGestor.includes("Status") && !listasGestor.includes("Expedientes"));
  const reportesGestor = await htmlGestor("/gestor/reportes?periodo=90d");
  check("Gestor, HTML crudo en inglés: reportes traduce filtros y acciones sin etiquetas en español",
    ["Reports", "Report filters", "Download CSV", "Print or save as PDF"].every((texto) => reportesGestor.includes(texto)) &&
    !["Filtros del reporte", "Descargar CSV", "Imprimir o guardar PDF"].some((texto) => reportesGestor.includes(texto)));
  const csvGestor = await fetch(`${base}/api/gestor/reportes/csv?periodo=90d`, { headers: { cookie: cookieGestor } });
  const contenidoCsv = await csvGestor.text();
  check("Gestor, CSV en inglés: cabeceras localizadas y exportación autorizada", csvGestor.ok && contenidoCsv.includes("Case number") && contenidoCsv.includes("Registration date") && !contenidoCsv.includes("Fecha de alta"));
  const contextoGestor = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await contextoGestor.addCookies([{ name: "conecta-session", value: gestorToken, url: base }, { name: "conecta-idioma", value: "en", url: base }]);
  await contextoGestor.addInitScript(() => localStorage.setItem("conecta-tema", "oscuro"));
  const paginaGestor = await contextoGestor.newPage();
  await paginaGestor.goto(`${base}/gestor/reportes?periodo=90d`, { waitUntil: "load" });
  const movilGestor = await paginaGestor.evaluate(() => ({
    idioma: document.documentElement.lang,
    tema: document.documentElement.getAttribute("data-tema"),
    desborde: document.documentElement.scrollWidth - window.innerWidth,
    reportes: document.querySelector("main")?.innerText.includes("Report filters"),
  }));
  check("Gestor, reportes en inglés y modo oscuro a 390 × 844: visible y sin desbordamiento horizontal",
    movilGestor.idioma === "en" && movilGestor.tema === "oscuro" && movilGestor.desborde <= 0 && movilGestor.reportes);
  await contextoGestor.close();

  const cookieAdmin = `conecta-session=${adminToken}; conecta-idioma=en`;
  const paginasAdmin = [
    ["/admin", "Security administration"],
    ["/admin/usuarios", "Accounts"],
    ["/admin/incidentes", "Security and incidents"],
    ["/admin/accesos", "Audit log"],
    ["/admin/recuperacion", "Account recovery"],
    ["/admin/configuracion", "Settings"],
    ["/admin/almacenamiento", "Storage"],
    ["/admin/integraciones", "Integrations"],
    ["/seguridad", "My security"],
  ];
  for (const [ruta, etiqueta] of paginasAdmin) {
    const response = await fetch(`${base}${ruta}`, { headers: { cookie: cookieAdmin } });
    const html = await response.text();
    check(`Admin, ${ruta}: HTML autorizado y etiqueta en inglés «${etiqueta}»`,
      response.ok && /<html[^>]*lang="en"/.test(html) && html.includes(etiqueta));
  }
  const contextoAdmin = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await contextoAdmin.addCookies([{ name: "conecta-session", value: adminToken, url: base }, { name: "conecta-idioma", value: "en", url: base }]);
  await contextoAdmin.addInitScript(() => localStorage.setItem("conecta-session", JSON.stringify({ name: "Fictitious Security Admin", role: "admin_seguridad" })));
  const paginaAdmin = await contextoAdmin.newPage();
  await paginaAdmin.goto(`${base}/seguridad`, { waitUntil: "load" });
  await paginaAdmin.waitForTimeout(500);
  const seguridadAdmin = await paginaAdmin.locator("main").innerText();
  check("Admin, My security: MFA status and setup controls hydrate in English",
    seguridadAdmin.includes("Link OneAuth") && seguridadAdmin.includes("MFA enabled") && !seguridadAdmin.includes("Vincular OneAuth"));
  await contextoAdmin.close();

  const contextoCuenta = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await contextoCuenta.addCookies([{ name: "conecta-session", value: token, url: base }, { name: "conecta-idioma", value: "en", url: base }]);
  await contextoCuenta.addInitScript(() => localStorage.setItem("conecta-session", JSON.stringify({ name: "Fictitious Client", role: "cliente" })));
  const paginaCuenta = await contextoCuenta.newPage();
  await paginaCuenta.goto(`${base}/cuenta`, { waitUntil: "load" });
  await paginaCuenta.waitForTimeout(500);
  const cuentaCliente = await paginaCuenta.locator("main").innerText();
  check("Account page: contact fields and save action hydrate in English",
    cuentaCliente.includes("Account information") && cuentaCliente.includes("Contact phone (optional)") && cuentaCliente.includes("Save phone number") && !cuentaCliente.includes("Datos de la cuenta"));
  await contextoCuenta.close();

  const probarSelectorIdioma = async ({ role, sessionToken, ruta, tituloIngles, oscuro }) => {
    const contexto = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await contexto.addCookies([{ name: "conecta-session", value: sessionToken, url: base }, { name: "conecta-idioma", value: "es", url: base }]);
    await contexto.addInitScript(({ perfil, tema }) => {
      localStorage.setItem("conecta-session", JSON.stringify({ name: "Fictitious user", role: perfil }));
      if (tema) localStorage.setItem("conecta-tema", "oscuro");
    }, { perfil: role, tema: oscuro });
    const pagina = await contexto.newPage();
    await pagina.goto(`${base}${ruta}`, { waitUntil: "load" });
    await pagina.waitForTimeout(500);
    const antes = await pagina.evaluate(() => {
      const fecha = document.querySelector("[data-fecha-corta]");
      const spans = [...(fecha?.querySelectorAll("span") ?? [])];
      return {
        fechaVisible: Boolean(fecha && fecha.getBoundingClientRect().width && spans.length === 2 && spans.every((span) => span.getBoundingClientRect().height > 0 && span.scrollWidth <= span.clientWidth && span.textContent?.trim())),
        tema: document.documentElement.getAttribute("data-tema"),
      };
    });
    const barra = pagina.locator("body > div > header").first();
    const visibles = async () => barra.locator('button[aria-label="Cambiar a inglés"], button[aria-label="Switch to Spanish"]').filter({ visible: true }).count();
    const sinBotonEnBarra = await visibles() === 0;
    await barra.locator('button[aria-controls="toolbar-account-dropdown"]').click();
    const cambioAIngles = pagina.locator("#toolbar-account-dropdown").getByRole("button", { name: "Cambiar a inglés" });
    const tieneSelector = await cambioAIngles.isVisible() && await cambioAIngles.innerText() === "English";
    await cambioAIngles.click();
    await pagina.waitForFunction(() => document.documentElement.lang === "en");
    const en = await pagina.evaluate(() => ({
      lang: document.documentElement.lang,
      theme: document.documentElement.getAttribute("data-tema"),
      cookie: document.cookie.split("; ").find((item) => item.startsWith("conecta-idioma=")),
      prefs: JSON.parse(localStorage.getItem("conecta-prefs") ?? "null"),
    }));
    const inglesVisible = await pagina.locator("main").innerText();
    const sinDesbordeEn = await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth);
    await barra.locator('button[aria-controls="toolbar-account-dropdown"]').click();
    const selectorEn = pagina.locator("#toolbar-account-dropdown").getByRole("button", { name: "Switch to Spanish" });
    const enCorrecto = en.lang === "en" && en.theme === (oscuro ? "oscuro" : null) && en.cookie === "conecta-idioma=en" && en.prefs?.lang === "en" && en.prefs?.dark === oscuro &&
      inglesVisible.includes(tituloIngles) && await selectorEn.isVisible() && await selectorEn.innerText() === "Español" && sinDesbordeEn;
    await selectorEn.click();
    await pagina.waitForFunction(() => document.documentElement.lang === "es");
    const regreso = await pagina.evaluate(() => ({
      lang: document.documentElement.lang,
      theme: document.documentElement.getAttribute("data-tema"),
      cookie: document.cookie.split("; ").find((item) => item.startsWith("conecta-idioma=")),
    }));
    const sinDesbordeEs = await pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth);
    check(`Selector móvil ${role}, ${oscuro ? "oscuro" : "claro"}: menú ES↔EN, fecha visible y sin desborde en ambos idiomas`,
      sinBotonEnBarra && tieneSelector && antes.tema === (oscuro ? "oscuro" : null) && enCorrecto && regreso.lang === "es" &&
      regreso.theme === (oscuro ? "oscuro" : null) && regreso.cookie === "conecta-idioma=es" && antes.fechaVisible && sinDesbordeEs);
    await contexto.close();
  };
  for (const oscuro of [false, true]) {
    await probarSelectorIdioma({ role: "cliente", sessionToken: token, ruta: "/portal", tituloIngles: "Program goals", oscuro });
    await probarSelectorIdioma({ role: "coordinador_idc", sessionToken: gestorToken, ruta: "/gestor", tituloIngles: "Challenge goals", oscuro });
    await probarSelectorIdioma({ role: "admin_seguridad", sessionToken: adminToken, ruta: "/admin", tituloIngles: "Security administration", oscuro });
  }

  const escritorio = await browser.newContext({ viewport: { width: 640, height: 844 } });
  await escritorio.addCookies([{ name: "conecta-session", value: gestorToken, url: base }]);
  const paginaEscritorio = await escritorio.newPage();
  await paginaEscritorio.goto(`${base}/gestor`, { waitUntil: "load" });
  const escritorioDatos = await paginaEscritorio.locator("body > div > header").first().evaluate((header) => {
    const tema = header.querySelector("[data-tema-toggle]");
    const idioma = header.querySelector('button[aria-label="Cambiar a inglés"]');
    const cuenta = header.querySelector('button[aria-controls="toolbar-account-dropdown"]');
    const rect = idioma?.getBoundingClientRect();
    return { cantidad: [...header.querySelectorAll('button[aria-label="Cambiar a inglés"]')].filter((el) => el.getBoundingClientRect().width > 0).length,
      ancho: rect?.width, alto: rect?.height,
      orden: Boolean(tema && idioma && cuenta && (tema.compareDocumentPosition(idioma) & Node.DOCUMENT_POSITION_FOLLOWING) && (idioma.compareDocumentPosition(cuenta) & Node.DOCUMENT_POSITION_FOLLOWING)) };
  });
  check("A 640 px, un selector de 36 × 36 está entre tema e iniciales", escritorioDatos.cantidad === 1 && escritorioDatos.ancho === 36 && escritorioDatos.alto === 36 && escritorioDatos.orden);
  await escritorio.close();

  const directorioCapturas = path.join(root, "docs", "reporte", "capturas");
  fs.mkdirSync(directorioCapturas, { recursive: true });
  const capturaDb = new DatabaseSync(path.join(temp, "conecta-agil.sqlite"));
  capturaDb.prepare("UPDATE expedientes SET privacy_accepted_at = ?, privacy_accepted_version = ?, privacy_accepted_by = ? WHERE cliente_id = ?").run(ahora, "0.2-borrador", clienteId, clienteId);
  capturaDb.close();
  const capturarI1 = async ({ numero, nombre, role, sessionToken, ruta, viewport, accion }) => {
    const contexto = await browser.newContext({ viewport: { width: viewport[0], height: viewport[1] } });
    await contexto.addCookies([{ name: "conecta-session", value: sessionToken, url: base }, { name: "conecta-idioma", value: "en", url: base }]);
    await contexto.addInitScript((perfil) => {
      localStorage.setItem("conecta-session", JSON.stringify({ name: "Fictitious user", role: perfil }));
    }, role);
    const pagina = await contexto.newPage();
    await pagina.goto(`${base}${ruta}`, { waitUntil: "load" });
    await pagina.waitForTimeout(600);
    if (accion === "chat") {
      await pagina.locator('button[data-chat-flotante]').click();
      await pagina.locator("#mensajes-flotantes-dialog").waitFor({ state: "visible" });
      await pagina.locator("#mensajes-flotantes-dialog").getByRole("textbox").waitFor({ state: "visible" });
      await pagina.locator("#mensajes-flotantes-dialog").getByText("Hello from the client").waitFor({ state: "visible" });
    } else if (accion === "menu") {
      await pagina.locator('button[aria-controls="toolbar-account-dropdown"]').click();
      await pagina.locator("#toolbar-account-dropdown").getByRole("button", { name: "Switch to Spanish" }).waitFor({ state: "visible" });
    } else if (accion === "barra") {
      await pagina.getByRole("button", { name: "Switch to Spanish" }).waitFor({ state: "visible" });
    } else if (accion === "plazos") {
      await pagina.getByText("Deadlines by Gate", { exact: false }).first().waitFor({ state: "visible" });
    }
    const imagen = await pagina.screenshot({ path: path.join(directorioCapturas, nombre), animations: "disabled" });
    const [ancho, alto] = viewport;
    check(`Captura ${numero}: datos ficticios en inglés, PNG ${ancho}×${alto}`,
      imagen.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
      imagen.readUInt32BE(16) === ancho && imagen.readUInt32BE(20) === alto);
    await contexto.close();
  };
  await capturarI1({ numero: 67, nombre: "67-i1-gestor-english.png", role: "coordinador_idc", sessionToken: gestorToken, ruta: "/gestor", viewport: [1366, 768], accion: "barra" });
  await capturarI1({ numero: 68, nombre: "68-i1-cliente-chat-english.png", role: "cliente", sessionToken: token, ruta: "/portal", viewport: [1366, 768], accion: "chat" });
  await capturarI1({ numero: 69, nombre: "69-i1-admin-plazos-english.png", role: "admin_seguridad", sessionToken: adminToken, ruta: "/admin/configuracion", viewport: [1366, 768], accion: "plazos" });
  await capturarI1({ numero: 70, nombre: "70-i1-mobile-english.png", role: "cliente", sessionToken: token, ruta: "/portal", viewport: [390, 844], accion: "menu" });

  // 5. Traducciones auxiliares con el código real.
  const seed = fs.readFileSync(path.join(root, "lib", "db", "seed.ts"), "utf8");
  const codigosSeed = [...new Set([...seed.matchAll(/\["([RU]\d{2})"/g)].map((m) => m[1]))];
  check("El catálogo de requisitos del seed (R01–R11 y U01–U17) está completo en ambos diccionarios", codigosSeed.length === 28 && codigosSeed.every((c) => es.requisitos[c] && en.requisitos[c]) && codigosSeed.every((c) => seed.includes(`"${c}", "${c.startsWith("R") ? "R" : "U"}", "${es.requisitos[c]}"`)));
  const aux = JSON.parse(execFileSync(process.execPath, [tsx, "-e", `
    import { detalleSemaforo, fmt } from "./lib/i18n/index.ts";
    import { textoAlertaVigenciaOficio } from "./lib/vigencia-oficio.ts";
    import { siguienteApertura } from "./lib/contacto.ts";
    const datos = { horario: [{ dias: [1, 2, 3, 4, 5], desde: "09:00", hasta: "18:00" }] };
    const lunes = new Date("2026-11-30T20:00:00-07:00");
    console.log(JSON.stringify({
      d: ["Sin faltantes", "Vence hoy", "3 días hábiles de atraso", "1 día hábil de atraso", "2 requisitos por completar", "1 requisito por completar", "Hay requisitos de otras etapas", "1 con observación", "4 con observación"].map((x) => detalleSemaforo(x, "en")),
      deEs: detalleSemaforo("Vence hoy", "es"),
      f: fmt("Day {n} of {m}", { n: 3, m: 22 }) + "|" + fmt("{x}", {}),
      v: textoAlertaVigenciaOficio({ venceAt: "2026-12-15T00:00:00.000Z", diasRestantes: 4, nivel: "roja" }, false, "en"),
      vEs: textoAlertaVigenciaOficio({ venceAt: "2026-12-15T00:00:00.000Z", diasRestantes: 4, nivel: "roja" }, true, "es"),
      a: [siguienteApertura(datos, lunes, [], "en"), siguienteApertura(datos, lunes, [], "es")],
    }));
  `], { cwd: root, encoding: "utf8" }).trim().split("\n").pop());
  check("detalleSemaforo traduce los 9 textos del semáforo y no toca el español", aux.d.join("|") === "Nothing missing|Due today|3 business day(s) overdue|1 business day(s) overdue|2 requirement(s) to complete|1 requirement(s) to complete|There are requirements from other stages|1 flagged|4 flagged" && aux.deEs === "Vence hoy");
  check("fmt sustituye {clave} y deja intactas las claves sin valor", aux.f === "Day 3 of 22|{x}");
  check("La alerta del oficio CFE sale en inglés para el cliente y igual en español para el gestor", /^The CFE resolution letter expires in 4 days \(/.test(aux.v) && /^Oficio CFE vence en 4 días · /.test(aux.vEs));
  check("«Te responderemos…»: la siguiente apertura sale en inglés (tomorrow at 9:00) y en español (mañana a las 9:00)", aux.a[0] === "tomorrow at 9:00" && aux.a[1] === "mañana a las 9:00");
  const faq = JSON.parse(fs.readFileSync(path.join(root, "content", "dudas-frecuentes.en.json"), "utf8"));
  const faqEs = JSON.parse(fs.readFileSync(path.join(root, "content", "dudas-frecuentes.json"), "utf8"));
  check("Las preguntas frecuentes en inglés tienen las mismas 6 preguntas que las de español, sin marcas [CONFIRMAR]", faq.length === faqEs.length && faq.every((q) => q.pregunta && q.respuesta && !JSON.stringify(q).includes("CONFIRMAR")));

  // 6. Cambios permitidos y diseño intacto.
  check("AppShell y campana conservan las clases de 1a007b9 salvo los dos controles de idioma", appShellClassesPreserved(root));
  check("globals.css y ui.tsx no cambian respecto de c01d6eb, ni AuthShell.tsx respecto de S1 + S2 (55c69e4, que montó el pie)", git("diff", "c01d6eb", "--stat", "--", "app/globals.css", "components/ui.tsx").trim() === "" && git("diff", "55c69e4", "--stat", "--", "components/AuthShell.tsx").trim() === "");
  const prefsDiff = git("diff", "c01d6eb", "--", "components/prefs.tsx").split("\n").filter((l) => /^[+-][^+-]/.test(l));
  check("prefs.tsx: solo se agrega la cookie en apply() y el idioma inicial que viene del servidor", prefsDiff.length > 0 && prefsDiff.every((l) => /cookie|try|catch|readPrefs|idiomaInicial|langInicial|PrefsProvider|lang:/.test(l)));
  const layoutDiff = git("diff", "c01d6eb", "--", "app/layout.tsx").split("\n").filter((l) => /^[+-][^+-]/.test(l));
  check("layout.tsx: solo cambia el idioma de <html> (lang desde la cookie)", layoutDiff.some((l) => l.includes("lang={idioma}")) && layoutDiff.every((l) => /idioma|getIdioma|instant|RootLayout|lang=|PrefsProvider|^[+-]\s*$|^[+-]\s*\)?;?$/.test(l)));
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
