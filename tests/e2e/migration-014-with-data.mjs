import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(process.argv[2] ?? process.cwd());
if (fs.existsSync(path.join(root, ".env.local"))) throw new Error("La prueba requiere una copia aislada sin .env.local.");
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "conecta-migration-014-"));
const dataDir = path.join(tempRoot, "data");
const databasePath = path.join(dataDir, "conecta-agil.sqlite");
const guardPath = path.join(tempRoot, "deny-external.cjs");
const egressLog = path.join(tempRoot, "blocked-egress.txt");
const tsx = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const timestamp = new Date(Date.now() - 180_000).toISOString();
let simulator;
let taskCalls = 0;
let pass = 0;
let fail = 0;
const failures = [];

function ok(name, condition) {
  if (condition) {
    pass += 1;
    console.log("  ✅", name);
  } else {
    fail += 1;
    failures.push(name);
    console.log("  ❌", name);
  }
}

function runTsx(script, env) {
  const result = spawnSync(process.execPath, [tsx, script], { cwd: root, env, encoding: "utf8", timeout: 60_000 });
  if (result.status !== 0) {
    const detail = `${result.stdout}\n${result.stderr}`.trim().slice(-1200);
    throw new Error(`${script} falló (${result.status ?? result.signal}).${detail ? ` ${detail}` : ""}`);
  }
}

function databaseQuery(sql, ...params) {
  const database = new DatabaseSync(databasePath);
  try { return database.prepare(sql).all(...params); } finally { database.close(); }
}

function fixtureSnapshot() {
  return {
    version: 1,
    eventType: "alta_expediente",
    folio: "IDC-DEMO-0001",
    createdAt: timestamp,
    responsible: "Gestor de prueba",
    tasks: Array.from({ length: 8 }, (_, index) => ({
      gate: index + 1,
      label: `Gate ${index + 1}`,
      status: "Pendiente",
      openedAt: null,
      closedAt: null,
      responsible: "Gestor de prueba",
      subtasks: [],
    })),
  };
}

const guardSource = `
const fs = require("node:fs");
const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw);
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    fs.appendFileSync(process.env.A11_MIGRATION_EGRESS_LOG, url.hostname + "\\\\n");
    throw new Error("External network is disabled in migration test.");
  }
  return fetchOriginal(input, init);
};
`;

try {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(guardPath, guardSource);
  const baseEnv = {
    ...process.env,
    APP_MODE: "local",
    NEXT_PUBLIC_MODO: "local",
    LOCAL_DATA_DIR: dataDir,
    MFA_ENCRYPTION_KEY: "014-migration-fixture-key-014-migration-fixture-key-014-migration-fixture-key",
    MFA_ENCRYPTION_KEY_ANTERIOR: "",
    EMAIL_TRANSPORT: "file",
    ZOHO_TRANSPORT: "file",
    A11_MIGRATION_EGRESS_LOG: egressLog,
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require "${guardPath.replaceAll("\\", "/")}"`.trim(),
  };
  runTsx("scripts/db-migrate.ts", baseEnv);
  runTsx("scripts/db-seed.ts", baseEnv);

  const database = new DatabaseSync(databasePath);
  const outboxId = "a11-migration-pending";
  const expedienteId = database.prepare("SELECT id FROM expedientes WHERE folio = ?").get("IDC-DEMO-0001").id;
  const pendingCreatedAt = new Date(Date.now() - 90_000).toISOString();
  const originalRows = [
    { id: outboxId, event_type: "alta_expediente", expediente_id: "fixture-expediente-id", payload_json: JSON.stringify(fixtureSnapshot()), status: "pendiente", attempts: 2, last_error: null, last_attempt_at: timestamp, zoho_id: null, created_at: pendingCreatedAt },
    { id: "a11-migration-sending", event_type: "requisito_validado", expediente_id: "fixture-expediente-id", payload_json: "{\"fixture\":\"sending\"}", status: "enviando", attempts: 3, last_error: "transient fixture error", last_attempt_at: timestamp, zoho_id: null, created_at: timestamp },
    { id: "a11-migration-sent", event_type: "cierre_gate", expediente_id: "fixture-expediente-id", payload_json: "{\"fixture\":\"sent\"}", status: "enviado", attempts: 1, last_error: null, last_attempt_at: timestamp, zoho_id: "{\"legacy\":\"id\"}", created_at: timestamp },
    { id: "a11-migration-failed", event_type: "oficio_resolutivo_registrado", expediente_id: "fixture-expediente-id", payload_json: "{\"fixture\":\"failed\"}", status: "fallido", attempts: 4, last_error: "safe fixture error", last_attempt_at: timestamp, zoho_id: null, created_at: timestamp },
  ];
  database.exec("PRAGMA foreign_keys = OFF");
  database.exec("BEGIN IMMEDIATE");
  database.exec(`
    CREATE TABLE outbox_legacy (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      expediente_id TEXT NOT NULL REFERENCES expedientes(id),
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pendiente', 'enviando', 'enviado', 'fallido')) DEFAULT 'pendiente',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      last_attempt_at TEXT,
      zoho_id TEXT,
      created_at TEXT NOT NULL
    );
  `);
  database.prepare(`
    INSERT INTO outbox_legacy (id, event_type, expediente_id, payload_json, status, attempts, last_error, last_attempt_at, zoho_id, created_at)
    SELECT id, event_type, ?, payload_json, status, attempts, last_error, last_attempt_at, zoho_id, created_at FROM outbox
  `).run(expedienteId);
  database.exec(`
    DROP TABLE outbox;
    ALTER TABLE outbox_legacy RENAME TO outbox;
    DROP TABLE zoho_user_sync;
    DELETE FROM schema_migrations WHERE filename = '014_zoho_user_sync_outbox.sql';
    CREATE INDEX idx_outbox_status_created ON outbox(status, created_at);
    CREATE INDEX idx_outbox_expediente_created ON outbox(expediente_id, created_at);
  `);
  const insert = database.prepare(`
    INSERT INTO outbox (id, event_type, expediente_id, payload_json, status, attempts, last_error, last_attempt_at, zoho_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const row of originalRows) {
    insert.run(row.id, row.event_type, expedienteId, row.payload_json, row.status, row.attempts, row.last_error, row.last_attempt_at, row.zoho_id, row.created_at);
  }
  database.exec("COMMIT");
  database.exec("PRAGMA foreign_keys = ON");
  database.close();

  const schema13Rows = databaseQuery(`
    SELECT id, event_type, expediente_id, payload_json, status, attempts, last_error, last_attempt_at, zoho_id, created_at
    FROM outbox ORDER BY id
  `);
  const schema13Hash = crypto.createHash("sha256").update(JSON.stringify(schema13Rows)).digest("hex");
  runTsx("scripts/db-migrate.ts", baseEnv);
  const migratedRows = databaseQuery(`
    SELECT id, event_type, expediente_id, payload_json, status, attempts, last_error, last_attempt_at, zoho_id, created_at
    FROM outbox ORDER BY id
  `);
  const migratedHash = crypto.createHash("sha256").update(JSON.stringify(migratedRows)).digest("hex");
  const entityRows = databaseQuery("SELECT entity_type, entity_id, expediente_id FROM outbox ORDER BY id");
  const schemaVersion = Number(databaseQuery("SELECT MAX(CAST(substr(filename, 1, 3) AS INTEGER)) AS version FROM schema_migrations")[0].version);
  ok("Migración 014 conserva exactamente filas de expedientes en varios estados", schema13Hash === migratedHash &&
    entityRows.every((row) => row.entity_type === "expediente" && row.entity_id === row.expediente_id));
  ok("La migración 014 aplica schema 14 y crea el estado de sincronización de Gestores", schemaVersion === 14 &&
    databaseQuery("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'zoho_user_sync'").length === 1);

  simulator = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const url = new URL(request.url, "http://127.0.0.1");
    response.setHeader("content-type", "application/json");
    if (url.pathname === "/accounts/oauth/v2/token" && request.method === "POST") {
      response.end(JSON.stringify({ access_token: "A11_MIGRATION_SIMULATOR_TOKEN", expires_in: 3600 }));
      return;
    }
    if (url.pathname === "/projects/restapi/portal/1001/projects/2002/tasks/" && request.method === "POST") {
      taskCalls += 1;
      response.end(JSON.stringify({ tasks: [{ id: String(8000 + taskCalls) }] }));
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ error: "simulator-route-not-found" }));
  });
  await new Promise((resolve) => simulator.listen(0, "127.0.0.1", resolve));
  const simulatorBase = `http://127.0.0.1:${simulator.address().port}`;
  const helperEnv = {
    ...baseEnv,
    ZOHO_TRANSPORT: "api",
    ZOHO_CLIENT_ID: "a11-migration-client",
    ZOHO_CLIENT_SECRET: "a11-migration-secret",
    ZOHO_REFRESH_TOKEN: "a11-migration-refresh",
    ZOHO_PORTAL_ID: "1001",
    ZOHO_PROJECT_ID: "2002",
    ZOHO_ACCOUNTS_URL: `${simulatorBase}/accounts`,
    ZOHO_PROJECTS_API_URL: `${simulatorBase}/projects`,
  };
  const helper = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      "--conditions=react-server",
      "--import",
      "tsx",
      "tests/e2e/migration-014-adapter.ts",
      outboxId,
    ], { cwd: root, env: helperEnv, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    child.once("error", reject);
    child.once("close", (status, signal) => resolve({ status, signal, stdout, stderr }));
  });
  if (helper.status !== 0) {
    const detail = `${helper.stdout}\n${helper.stderr}`.trim().slice(-1200);
    throw new Error(`El adaptador aislado falló (${helper.status ?? helper.signal}).${detail ? ` ${detail}` : ""}`);
  }
  const sentRow = databaseQuery("SELECT status FROM outbox WHERE id = ?", outboxId)[0];
  ok("El adaptador existente envía las tareas de una fila migrada", helper.status === 0 &&
    helper.stdout.includes("MIGRATION_014_ADAPTER_OK") && sentRow?.status === "enviado" && taskCalls === 8);
  ok("No se intentó tráfico fuera del simulador durante la migración y el envío", !fs.existsSync(egressLog));
} catch (error) {
  fail += 1;
  failures.push("Error interno de la prueba de migración 014");
  console.error("  ❌ Error interno de la prueba de migración 014:", error instanceof Error ? error.message : "error desconocido");
} finally {
  if (simulator) await new Promise((resolve) => simulator.close(resolve));
  try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {}
  console.log(`\nMIGRACIÓN 014: ${pass} ✅ / ${fail} ❌`);
  if (fail) {
    console.error("Falló la prueba migración-014-with-data.mjs.");
    process.exitCode = 1;
  }
}
