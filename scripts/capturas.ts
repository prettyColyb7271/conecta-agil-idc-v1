import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const outputDir = path.resolve(root, "docs", "reporte", "capturas");
const names = [
  "01-inicio-sesion.png",
  "02-preferencias-modo-oscuro.png",
  "03-solicitud-registro.png",
  "04-seguridad-mfa-sin-qr.png",
  "05-portal-privacidad-captura.png",
  "06-portal-documentos-observacion.png",
  "07-portal-avance-gate-5.png",
  "08-formatos-cfe-vista-previa.png",
  "09-gestor-inicio-indicadores.png",
  "10-proyectos-alta-asignacion.png",
  "11-revision-validacion-requisitos.png",
  "12-revision-flujo-firma.png",
  "13-revision-acuse-cfe.png",
  "14-revision-oficio-vigencia.png",
  "15-revision-inspeccion-uiie.png",
  "16-revision-cierre-gate-8.png",
  "17-admin-cuentas.png",
  "18-admin-bitacora.png",
  "19-admin-integraciones-zoho.png",
  "20-portal-cliente-movil.png",
  "21-admin-inicio-seguridad.png",
  "22-reproceso-cfe-semaforo.png",
  "22b-reproceso-cfe-cliente.png",
];
const env = {
  ...process.env,
  APP_MODE: "local",
  NEXT_PUBLIC_MODO: "local",
  CAPTURAS: "1",
  CAPTURAS_DIR: outputDir,
  MFA_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  MFA_REQUIRED_ROLES: "admin_seguridad",
  EMAIL_TRANSPORT: "file",
  EMAIL_FROM: "Conecta Agil <no-reply@example.invalid>",
  RESEND_API_KEY: "",
  ZOHO_TRANSPORT: "file",
  ZOHO_CLIENT_ID: "",
  ZOHO_CLIENT_SECRET: "",
  ZOHO_REFRESH_TOKEN: "",
  ZOHO_PORTAL_ID: "",
  ZOHO_PROJECT_ID: "",
  ZOHO_DC: "com",
};

const child = spawn(process.execPath, ["tests/e2e/corrida-ui-g0-g7.mjs", root], {
  cwd: root,
  env,
  stdio: "inherit",
});

child.once("error", (error) => {
  console.error("No se pudo iniciar la generación aislada de capturas.", error);
  process.exitCode = 1;
});

child.once("exit", (code) => {
  if (code !== 0) {
    process.exitCode = code ?? 1;
    return;
  }
  try {
    for (const [index, name] of names.entries()) {
      const file = path.join(outputDir, name);
      if (!fs.existsSync(file)) throw new Error(`Falta la captura ${name}.`);
      const bytes = fs.readFileSync(file);
      if (bytes.length < 100 || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
        throw new Error(`La captura ${name} no es un PNG válido.`);
      }
      const width = bytes.readUInt32BE(16);
      const height = bytes.readUInt32BE(20);
      if (index === 18) {
        if (width < 900 || height < 768) throw new Error(`La captura ${name} debe mostrar completo el panel de Zoho; mide ${width}x${height}.`);
      } else {
        const expected = index === 19 ? [390, 844] : [1366, 768];
        if (width !== expected[0] || height !== expected[1]) {
          throw new Error(`La captura ${name} no tiene el tamaño esperado ${expected.join("x")}.`);
        }
      }
      const observationHash = crypto.createHash("sha256").update(fs.readFileSync(path.join(outputDir, "06-portal-documentos-observacion.png"))).digest("hex");
      const reprocessHash = crypto.createHash("sha256").update(fs.readFileSync(path.join(outputDir, "22b-reproceso-cfe-cliente.png"))).digest("hex");
      if (observationHash === reprocessHash) {
        throw new Error("La captura 06 debe mostrar una observación normal, distinta del reproceso CFE de la 22b.");
      }
    }
    const accounts = spawnSync(process.execPath, ["tests/e2e/supervisor-a10b-cuentas.mjs", root], {
      cwd: root,
      env,
      stdio: "inherit",
    });
    if (accounts.error || accounts.status !== 0) {
      throw new Error("No se pudieron generar las capturas ficticias A10b en la copia aislada.");
    }
    for (const name of ["a10b-cuentas-filtros.png", "a10b-accesos-cuenta.png"]) {
      const file = path.join(outputDir, name);
      if (!fs.existsSync(file)) throw new Error(`Falta la captura ${name}.`);
      const image = fs.readFileSync(file);
      if (image.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
        image.readUInt32BE(16) !== 1366 || image.readUInt32BE(20) !== 768) {
        throw new Error(`La captura ${name} no mide 1366×768.`);
      }
    }
    const indicators = spawnSync(process.execPath, ["tests/e2e/supervisor-a13-indicadores.mjs", root], {
      cwd: root,
      env,
      stdio: "inherit",
    });
    if (indicators.error || indicators.status !== 0) throw new Error("No se pudieron generar las capturas ficticias A13.");
    const chart = fs.readFileSync(path.join(outputDir, "36-gestor-grafica-mensual.png"));
    if (chart.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
      chart.readUInt32BE(16) !== 1366 || chart.readUInt32BE(20) !== 768) {
      throw new Error("La captura 36 no mide 1366×768.");
    }
    const adminChart = fs.readFileSync(path.join(outputDir, "37-admin-inicio-graficas.png"));
    if (adminChart.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
      adminChart.readUInt32BE(16) !== 1366 || adminChart.readUInt32BE(20) < 768) {
      throw new Error("La captura 37 no tiene el tamaño esperado.");
    }
    const chat = spawnSync(process.execPath, ["tests/e2e/supervisor-d1-chat.mjs", root], {
      cwd: root,
      env,
      stdio: "inherit",
    });
    if (chat.error || chat.status !== 0) throw new Error("No se pudieron generar las capturas ficticias D1.");
    const chatNames = [
      "40-d1-chat-cliente.png",
      "41-d1-chat-gestor.png",
      "42-d1-pendientes.png",
      "43-d1-chat-cliente-movil.png",
      "44-d1b-boton-contador.png",
    ];
    for (const [index, name] of chatNames.entries()) {
      const image = fs.readFileSync(path.join(outputDir, name));
      const [width, height] = index === 3 ? [390, 844] : [1366, 768];
      if (image.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
        image.readUInt32BE(16) !== width || image.readUInt32BE(20) !== height) {
        throw new Error(`La captura ${name} no mide ${width}×${height}.`);
      }
    }
    const toolbar = spawnSync(process.execPath, ["tests/e2e/supervisor-d1c-barra.mjs", root], {
      cwd: root,
      env,
      stdio: "inherit",
    });
    if (toolbar.error || toolbar.status !== 0) throw new Error("No se pudieron generar las capturas ficticias D1c.");
    const toolbarNames = [
      "45-d1c-barra-gestor-notificaciones.png",
      "46-d1c-barra-cliente-cuenta.png",
      "47-d1c-barra-admin.png",
      "48-d1c-barra-movil.png",
    ];
    for (const [index, name] of toolbarNames.entries()) {
      const image = fs.readFileSync(path.join(outputDir, name));
      const [width, height] = index === 3 ? [390, 844] : [1366, 768];
      if (image.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
        image.readUInt32BE(16) !== width || image.readUInt32BE(20) !== height) {
        throw new Error(`La captura ${name} no mide ${width}×${height}.`);
      }
    }
    console.log(`Capturas verificadas: ${names.length} imágenes base + 2 de A10b + 2 de A13 + 5 de D1b + 4 de D1c; 36 PNG en total.`);
  } catch (error) {
    console.error("La verificación de capturas falló.", error);
    process.exitCode = 1;
  }
});
