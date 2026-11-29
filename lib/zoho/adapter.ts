import "server-only";

import fs from "node:fs/promises";
import path from "node:path";
import { getDatabase } from "@/lib/db/sqlite";
import { getLocalDataDir } from "@/lib/adapters/config";
import { enqueueZohoUserActiveExpedientes, hasCurrentClientConsent, type ZohoSnapshot } from "@/lib/zoho/outbox";
import { canEnableZohoCrmSync, canEnableZohoManagerSync, getIntegrationValue, getZohoTransport, hasPlatformZohoManagerSyncConnection, isZohoCrmSyncEnabled, isZohoManagerSyncEnabled } from "@/lib/integrations/settings";

type OutboxRow = {
  id: string;
  event_type: string;
  entity_type: "expediente" | "usuario";
  entity_id: string;
  expediente_id: string | null;
  payload_json: string;
  status: "pendiente" | "enviando" | "enviado" | "fallido";
  attempts: number;
  last_error: string | null;
  last_attempt_at: string | null;
  zoho_id: string | null;
  created_at: string;
};

type ZohoIds = { gates: Record<string, string> };
type CachedToken = { value: string; expiresAt: number };

let cachedToken: CachedToken | null = null;
let tokenRequest: Promise<string> | null = null;
let tokenCacheVersion = 0;
const deliveryQueues = new Map<string, Promise<void>>();

const dataCenters: Record<string, string> = {
  com: "com",
  eu: "eu",
  in: "in",
  au: "com.au",
  jp: "jp",
  ca: "ca",
  sa: "sa",
};

export function zohoDataCenterDomain(dataCenter = getIntegrationValue("zoho_dc") ?? "com"): string {
  const key = dataCenter.trim().toLowerCase();
  const domain = dataCenters[key];
  if (!domain) throw new Error("ZOHO_DC debe ser com, eu, in, au, jp, ca o sa.");
  return domain;
}

function safeIds(value: string | null): ZohoIds {
  if (!value) return { gates: {} };
  try {
    const parsed = JSON.parse(value) as ZohoIds;
    return parsed && typeof parsed.gates === "object" && parsed.gates !== null
      ? { gates: Object.fromEntries(Object.entries(parsed.gates).filter((entry): entry is [string, string] => typeof entry[1] === "string")) }
      : { gates: {} };
  } catch {
    return { gates: {} };
  }
}

function saveZohoIds(id: string, ids: ZohoIds): void {
  getDatabase().prepare("UPDATE outbox SET zoho_id = ? WHERE id = ?").run(JSON.stringify(ids), id);
}

async function sendToFile(row: OutboxRow, snapshot: ZohoSnapshot): Promise<string> {
  const directory = path.join(getLocalDataDir(), "zoho-outbox");
  const destination = path.join(directory, `${row.created_at.replaceAll(/[^0-9A-Za-z._-]/g, "_")}-${row.id}.json`);
  const temporary = `${destination}.tmp`;
  try {
    await fs.mkdir(directory, { recursive: true });
    try {
      const existing = JSON.parse(await fs.readFile(destination, "utf8")) as { outboxId?: string };
      if (existing.outboxId === row.id) return `file:${row.id}`;
      throw new Error("El archivo destino de Zoho no corresponde al envío.");
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
    }
    await fs.writeFile(temporary, JSON.stringify({ outboxId: row.id, eventType: row.event_type, payload: snapshot }, null, 2), { flag: "wx" });
    await fs.rename(temporary, destination);
    return `file:${row.id}`;
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => undefined);
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "error";
    throw new Error(`No se pudo escribir el archivo de Zoho (${code}).`);
  }
}

async function accessToken(forceRenew = false, rejectedToken?: string): Promise<string> {
  if (forceRenew && rejectedToken && cachedToken?.value !== rejectedToken && cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }
  if (forceRenew) cachedToken = null;
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.value;
  if (tokenRequest) return tokenRequest;

  const clientId = getIntegrationValue("zoho_client_id")?.trim();
  const clientSecret = getIntegrationValue("zoho_client_secret")?.trim();
  const refreshToken = getIntegrationValue("zoho_refresh_token")?.trim();
  if (!clientId || !clientSecret || !refreshToken) throw new Error("ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET y ZOHO_REFRESH_TOKEN son obligatorios para el transporte api.");
  const accountsRoot = getIntegrationValue("zoho_accounts_url")?.trim().replace(/\/+$/, "") || `https://accounts.zoho.${zohoDataCenterDomain()}`;
  const accountsUrl = `${accountsRoot}/oauth/v2/token`;
  const body = new URLSearchParams({ grant_type: "refresh_token", client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken });
  const cacheVersion = tokenCacheVersion;
  const request = (async () => {
    let response: Response;
    try {
      response = await fetch(accountsUrl, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
    } catch {
      throw new Error("No se pudo conectar con el servicio OAuth de Zoho.");
    }
    if (response.status === 429) throw new Error("Zoho limitó las peticiones; usa Reintentar en unos minutos.");
    if (!response.ok) throw new Error(`Zoho OAuth rechazó la solicitud (HTTP ${response.status}).`);
    const result = await response.json() as { access_token?: unknown; expires_in?: unknown };
    if (typeof result.access_token !== "string" || !result.access_token) throw new Error("Zoho OAuth no devolvió un token de acceso.");
    const expiresIn = typeof result.expires_in === "number" && Number.isFinite(result.expires_in) && result.expires_in > 0
      ? result.expires_in
      : 50 * 60;
    if (tokenCacheVersion === cacheVersion) {
      cachedToken = { value: result.access_token, expiresAt: Date.now() + Math.max(0, expiresIn - 60) * 1000 };
    }
    return result.access_token;
  })();
  tokenRequest = request;
  try {
    return await request;
  } finally {
    if (tokenRequest === request) tokenRequest = null;
  }
}

async function sendZohoRequest(url: string, token: string, body: URLSearchParams): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/x-www-form-urlencoded" },
      body,
    });
  } catch {
    throw new Error("No se pudo conectar con Zoho Projects.");
  }
  return response;
}

async function zohoRequest(url: string, body: URLSearchParams): Promise<unknown> {
  let token = await accessToken();
  let response = await sendZohoRequest(url, token, body);
  if (response.status === 401) {
    token = await accessToken(true, token);
    response = await sendZohoRequest(url, token, body);
  }
  if (response.status === 429) {
    throw new Error("Zoho limitó las peticiones; usa Reintentar en unos minutos.");
  }
  if (!response.ok) {
    throw new Error(`Zoho Projects rechazó la solicitud (HTTP ${response.status}).`);
  }
  return response.json();
}

type ZohoProjectUser = { id: string; email: string; active: boolean };

function zohoProjectUsersUrl(): string {
  const portal = getIntegrationValue("zoho_portal_id")?.trim();
  const project = getIntegrationValue("zoho_project_id")?.trim();
  if (!portal || !project || !/^[A-Za-z0-9_-]{1,128}$/.test(portal) || !/^[A-Za-z0-9_-]{1,128}$/.test(project)) {
    throw new Error("USER_SYNC_CONFIGURATION");
  }
  const apiRoot = getIntegrationValue("zoho_projects_api_url")?.trim().replace(/\/+$/, "") ||
    `https://projectsapi.zoho.${zohoDataCenterDomain()}`;
  return `${apiRoot}/restapi/portal/${encodeURIComponent(portal)}/projects/${encodeURIComponent(project)}/users/`;
}

async function zohoUsersRequest(
  url: string,
  method: "GET" | "POST" | "DELETE",
  body?: URLSearchParams,
): Promise<unknown> {
  let token = await accessToken();
  const send = async (value: string) => {
    try {
      return await fetch(url, {
        method,
        headers: {
          authorization: `Bearer ${value}`,
          ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}),
        },
        ...(body ? { body } : {}),
      });
    } catch {
      throw new Error("USER_SYNC_NETWORK");
    }
  };
  let response = await send(token);
  if (response.status === 401) {
    token = await accessToken(true, token);
    response = await send(token);
  }
  if (response.status === 429) throw new Error("USER_SYNC_RATE_LIMIT");
  if (!response.ok) {
    const responseText = (await response.text()).slice(0, 2000);
    if (/user[_\s-]*(?:limit|count)|maximum.{0,30}users|plan.{0,30}limit|exceed.{0,30}user/i.test(responseText)) {
      throw new Error("USER_SYNC_PLAN_LIMIT");
    }
    if (response.status === 401 || response.status === 403) throw new Error("USER_SYNC_AUTH");
    throw new Error("USER_SYNC_REJECTED");
  }
  if (method === "DELETE") return null;
  try {
    return await response.json();
  } catch {
    throw new Error("USER_SYNC_RESPONSE");
  }
}

function parseProjectUsers(value: unknown): ZohoProjectUser[] {
  if (!value || typeof value !== "object" || !Array.isArray((value as { users?: unknown }).users)) {
    throw new Error("USER_SYNC_RESPONSE");
  }
  return ((value as { users: unknown[] }).users).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const idValue = record.id_string ?? record.id;
    const id = typeof idValue === "number" && Number.isSafeInteger(idValue) ? String(idValue) : idValue;
    if (typeof id !== "string" || !/^\d{1,32}$/.test(id) || typeof record.email !== "string") return [];
    return [{ id, email: record.email.toLowerCase(), active: record.active !== false }];
  });
}

async function getZohoProjectUser(email: string): Promise<ZohoProjectUser | null> {
  const users = await zohoUsersRequest(zohoProjectUsersUrl(), "GET");
  return parseProjectUsers(users).find((user) => user.email === email.toLowerCase() && user.active) ?? null;
}

function zohoUserId(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const users = (value as { users?: unknown }).users;
  if (!Array.isArray(users) || !users[0] || typeof users[0] !== "object") return null;
  const record = users[0] as Record<string, unknown>;
  const idValue = record.id_string ?? record.id;
  const id = typeof idValue === "number" && Number.isSafeInteger(idValue) ? String(idValue) : idValue;
  return typeof id === "string" && /^\d{1,32}$/.test(id) ? id : null;
}

async function sendZohoUserEvent(row: OutboxRow): Promise<string> {
  if (!isZohoManagerSyncEnabled() || getZohoTransport() !== "api") throw new Error("USER_SYNC_DISABLED");
  try {
    if (!canEnableZohoManagerSync()) throw new Error("USER_SYNC_SCOPES_MISSING");
  } catch {
    throw new Error("USER_SYNC_SCOPES_MISSING");
  }
  if (!hasPlatformZohoManagerSyncConnection()) throw new Error("USER_SYNC_CONFIGURATION");
  const user = getDatabase().prepare(
    "SELECT email, role, status FROM users WHERE id = ?",
  ).get(row.entity_id) as { email: string; role: string; status: string } | undefined;
  if (!user || user.role !== "coordinador_idc") throw new Error("USER_SYNC_NOT_AVAILABLE");

  if (row.event_type === "usuario_zoho_alta") {
    if (user.status !== "activo") throw new Error("USER_SYNC_NOT_AVAILABLE");
    const existing = await getZohoProjectUser(user.email);
    if (existing) return existing.id;
    const body = new URLSearchParams({ email: user.email, role: "employee" });
    const result = await zohoUsersRequest(zohoProjectUsersUrl(), "POST", body);
    const id = zohoUserId(result);
    if (!id) throw new Error("USER_SYNC_RESPONSE");
    return id;
  }

  if (row.event_type !== "usuario_zoho_baja") throw new Error("USER_SYNC_NOT_AVAILABLE");
  const existing = await getZohoProjectUser(user.email);
  if (!existing) return JSON.stringify({ removed: true });

  const deleteUrl = `${zohoProjectUsersUrl().replace("/projects/", "/project/")}${encodeURIComponent(existing.id)}/`;
  await zohoUsersRequest(deleteUrl, "DELETE");
  return JSON.stringify({ removed: true });
}

function isCrmEvent(eventType: string): boolean {
  return eventType === "contacto_crm_alta" || eventType === "contacto_crm_actualizacion" || eventType === "contacto_crm_baja";
}

async function crmRequest(url: string, method: "POST" | "PUT", body: object, checkState: () => void): Promise<unknown> {
  let token = await accessToken();
  const send = async (value: string) => {
    checkState();
    try {
      return await fetch(url, {
        method,
        headers: { authorization: `Zoho-oauthtoken ${value}`, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error("CRM_NETWORK");
    }
  };
  let response = await send(token);
  if (response.status === 401) {
    token = await accessToken(true, token);
    response = await send(token);
  }
  if (response.status === 429) throw new Error("CRM_RATE_LIMIT");
  if (response.status === 401 || response.status === 403) throw new Error("CRM_AUTH");
  if (!response.ok) throw new Error("CRM_REJECTED");
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error("CRM_RESPONSE");
  }
  if (!result || typeof result !== "object" || !Array.isArray((result as { data?: unknown }).data)) throw new Error("CRM_RESPONSE");
  const data = (result as { data: unknown[] }).data;
  if (data.length !== 1 || !data[0] || typeof data[0] !== "object") throw new Error("CRM_RESPONSE");
  const item = data[0] as { status?: unknown; code?: unknown };
  if ((item.status !== undefined && item.status !== "success") || item.code !== "SUCCESS") {
    if (item.code === "API_LIMIT_EXCEEDED" || item.code === "TOO_MANY_REQUESTS") throw new Error("CRM_RATE_LIMIT");
    throw new Error("CRM_REJECTED");
  }
  return data[0];
}

async function sendZohoCrmEvent(row: OutboxRow): Promise<string> {
  if (!isZohoCrmSyncEnabled() || getZohoTransport() !== "api") throw new Error("CRM_DISABLED");
  if (!canEnableZohoCrmSync()) throw new Error("CRM_SCOPES_MISSING");
  if (!hasPlatformZohoManagerSyncConnection()) throw new Error("CRM_CONFIGURATION");
  const database = getDatabase();
  const user = database.prepare("SELECT display_name, apellidos, email, telefono_contacto, role, status FROM users WHERE id = ?")
    .get(row.entity_id) as { display_name: string; apellidos: string | null; email: string; telefono_contacto: string | null; role: string; status: string } | undefined;
  if (!user || user.role !== "cliente") throw new Error("CRM_NOT_AVAILABLE");
  const sync = database.prepare("SELECT zoho_contact_id FROM zoho_crm_contact_sync WHERE user_id = ?").get(row.entity_id) as
    { zoho_contact_id: string | null } | undefined;
  let contactId = sync?.zoho_contact_id ?? null;
  if (contactId && !/^\d{1,32}$/.test(contactId)) throw new Error("CRM_RESPONSE");
  const root = (process.env.ZOHO_CRM_API_URL?.trim().replace(/\/+$/, "") || `https://www.zohoapis.${zohoDataCenterDomain()}`) + "/crm/v7/Contacts";
  const checkState = () => {
    if (!isZohoCrmSyncEnabled() || getZohoTransport() !== "api") throw new Error("CRM_DISABLED");
    if (latestNonConsolidatedUserRow(row.entity_id, true)?.id !== row.id) throw new Error("CRM_SUPERSEDED");
    const current = database.prepare("SELECT role, status FROM users WHERE id = ?").get(row.entity_id) as
      { role: string; status: string } | undefined;
    if (!current || current.role !== "cliente" ||
      (row.event_type === "contacto_crm_baja" ? current.status !== "baja" :
        current.status !== "activo" || !hasCurrentClientConsent(row.entity_id))) throw new Error("CRM_NOT_AVAILABLE");
  };

  if (row.event_type === "contacto_crm_baja") {
    if (user.status !== "baja") throw new Error("CRM_NOT_AVAILABLE");
    if (!contactId) return "";
    await crmRequest(`${root}/${encodeURIComponent(contactId)}/actions/add_tags`, "POST", { tags: [{ name: "Baja en plataforma" }] }, checkState);
    return contactId;
  }
  if (user.status !== "activo" || !hasCurrentClientConsent(row.entity_id)) throw new Error("CRM_NOT_AVAILABLE");
  const folios = database.prepare("SELECT folio FROM expedientes WHERE cliente_id = ? ORDER BY folio").all(row.entity_id) as Array<{ folio: string }>;
  const contact = {
    ...(user.apellidos ? { First_Name: user.display_name } : {}),
    Last_Name: user.apellidos || user.display_name,
    Email: user.email,
    ...(user.telefono_contacto || contactId ? { Phone: user.telefono_contacto } : {}),
    Description: folios.map((item) => item.folio).join("\n"),
  };
  const result = await crmRequest(contactId ? `${root}/${encodeURIComponent(contactId)}` : `${root}/upsert`,
    contactId ? "PUT" : "POST", { data: [contact], ...(contactId ? {} : { duplicate_check_fields: ["Email"] }) }, checkState) as
    { details?: { id?: unknown } };
  const id = result.details?.id;
  if (typeof id !== "string" || !/^\d{1,32}$/.test(id)) throw new Error("CRM_RESPONSE");
  contactId = id;
  database.prepare("UPDATE zoho_crm_contact_sync SET zoho_contact_id = ? WHERE user_id = ?").run(contactId, row.entity_id);
  const previous = database.prepare(`
    SELECT event_type FROM outbox WHERE entity_type = 'usuario' AND entity_id = ?
      AND event_type IN ('contacto_crm_alta', 'contacto_crm_actualizacion', 'contacto_crm_baja')
      AND status = 'enviado' AND zoho_id = ?
    ORDER BY created_at DESC, rowid DESC LIMIT 1
  `).get(row.entity_id, contactId) as { event_type: string } | undefined;
  if (previous?.event_type === "contacto_crm_baja") {
    await crmRequest(`${root}/${encodeURIComponent(contactId)}/actions/remove_tags`, "POST", { tags: [{ name: "Baja en plataforma" }] }, checkState);
  }
  return contactId;
}

function responseTaskId(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const tasks = (value as { tasks?: unknown }).tasks;
  if (!Array.isArray(tasks) || !tasks[0] || typeof tasks[0] !== "object") return null;
  const task = tasks[0] as { id?: unknown; id_string?: unknown };
  if (typeof task.id_string === "string" && /^\d+$/.test(task.id_string)) return task.id_string;
  if (typeof task.id === "string" && /^\d+$/.test(task.id)) return task.id;
  if (typeof task.id === "number" && Number.isSafeInteger(task.id) && task.id >= 0) return String(task.id);
  return null;
}

function description(snapshot: ZohoSnapshot, gate: ZohoSnapshot["tasks"][number]): string {
  const subtasks = gate.subtasks.map((item) => `${item.label}: ${item.status}${item.date ? ` (${item.date})` : ""}`).join("\n");
  return [
    `Folio: ${snapshot.folio}`,
    `Estado: ${gate.status}`,
    `Responsable: ${gate.responsible}`,
    gate.openedAt ? `Registro: ${gate.openedAt}` : "",
    gate.closedAt ? `Cierre: ${gate.closedAt}` : "",
    subtasks,
  ].filter(Boolean).join("\n");
}

function taskChanged(previous: ZohoSnapshot["tasks"][number] | undefined, current: ZohoSnapshot["tasks"][number]): boolean {
  if (!previous) return true;
  return previous.status !== current.status ||
    previous.openedAt !== current.openedAt ||
    previous.closedAt !== current.closedAt ||
    previous.responsible !== current.responsible ||
    (isZohoManagerSyncEnabled() && previous.responsibleZohoUserId !== current.responsibleZohoUserId) ||
    JSON.stringify(previous.subtasks) !== JSON.stringify(current.subtasks);
}

function lastSuccessfulApiSnapshot(expedienteId: string): { zoho_id: string; payload_json: string } | undefined {
  const rows = getDatabase().prepare(`
    SELECT zoho_id, payload_json FROM outbox
    WHERE expediente_id = ? AND status = 'enviado' AND zoho_id IS NOT NULL
    ORDER BY created_at DESC, rowid DESC
  `).all(expedienteId) as Array<{ zoho_id: string; payload_json: string }>;
  return rows.find((candidate) => Object.keys(safeIds(candidate.zoho_id).gates).length > 0);
}

function lastKnownApiIds(expedienteId: string): string | null {
  const rows = getDatabase().prepare(`
    SELECT zoho_id FROM outbox
    WHERE expediente_id = ? AND zoho_id IS NOT NULL
    ORDER BY created_at DESC, rowid DESC
  `).all(expedienteId) as Array<{ zoho_id: string }>;
  const gates: Record<string, string> = {};
  for (const candidate of rows) {
    for (const [gate, id] of Object.entries(safeIds(candidate.zoho_id).gates)) {
      if (!(gate in gates)) gates[gate] = id;
    }
  }
  return Object.keys(gates).length > 0 ? JSON.stringify({ gates }) : null;
}

async function sendToApi(row: OutboxRow, snapshot: ZohoSnapshot): Promise<string> {
  if (!row.expediente_id) throw new Error("El envío no tiene un expediente asociado.");
  const portal = getIntegrationValue("zoho_portal_id")?.trim();
  const project = getIntegrationValue("zoho_project_id")?.trim();
  if (!portal || !project) throw new Error("ZOHO_PORTAL_ID y ZOHO_PROJECT_ID son obligatorios para el transporte api.");
  const domain = zohoDataCenterDomain();
  const projectsApiRoot = getIntegrationValue("zoho_projects_api_url")?.trim().replace(/\/+$/, "") || `https://projectsapi.zoho.${domain}`;
  const root = `${projectsApiRoot}/restapi/portal/${encodeURIComponent(portal)}/projects/${encodeURIComponent(project)}/tasks`;
  const previous = lastSuccessfulApiSnapshot(row.expediente_id);
  const ids = safeIds(lastKnownApiIds(row.expediente_id));
  for (const [gate, id] of Object.entries(safeIds(row.zoho_id).gates)) {
    if (!(gate in ids.gates)) ids.gates[gate] = id;
  }
  const previousTasks = previous ? (JSON.parse(previous.payload_json) as ZohoSnapshot).tasks : [];

  for (const task of snapshot.tasks) {
    const taskId = ids.gates[String(task.gate)];
    const previousTask = previousTasks.find((item) => item.gate === task.gate);
    if (taskId && !taskChanged(previousTask, task)) continue;
    const body = new URLSearchParams({
      name: `${snapshot.folio} - ${task.label}`,
      description: description(snapshot, task),
      percent_complete: task.status === "Cerrado" ? "100" : task.status === "Pendiente" ? "0" : "50",
    });
    if (isZohoManagerSyncEnabled()) {
      if (task.responsibleZohoUserId) body.set("person_responsible", task.responsibleZohoUserId);
      else if (taskId) body.set("person_responsible", "0");
    }
    const url = taskId ? `${root}/${encodeURIComponent(taskId)}/` : `${root}/`;
    const result = await zohoRequest(url, body);
    const returnedId = responseTaskId(result);
    if (!taskId && !returnedId) throw new Error("Zoho Projects no devolvió el identificador de una tarea.");
    ids.gates[String(task.gate)] = taskId ?? returnedId!;
    saveZohoIds(row.id, ids);
  }
  return JSON.stringify(ids);
}

export function clearZohoAccessTokenCache(): void {
  tokenCacheVersion += 1;
  cachedToken = null;
  tokenRequest = null;
}

export function getZohoAccessToken(): Promise<string> {
  return accessToken();
}

function readRow(id: string): OutboxRow | undefined {
  return getDatabase().prepare(`
    SELECT id, event_type, entity_type, entity_id, expediente_id, payload_json, status, attempts,
      last_error, last_attempt_at, zoho_id, created_at
    FROM outbox WHERE id = ?
  `).get(id) as OutboxRow | undefined;
}

type OrderedOutboxRow = { id: string; created_at: string; rowid: number };
type LatestOutboxRow = {
  id: string;
  status: OutboxRow["status"];
  zoho_id: string | null;
  last_attempt_at: string | null;
  created_at: string;
  rowid: number;
};

function pendingRows(expedienteId: string): OrderedOutboxRow[] {
  return getDatabase().prepare(`
    SELECT id, created_at, rowid FROM outbox
    WHERE expediente_id = ? AND status = 'pendiente'
    ORDER BY created_at, rowid
  `).all(expedienteId) as OrderedOutboxRow[];
}

function pendingUserRows(userId: string, crm = false): OrderedOutboxRow[] {
  return getDatabase().prepare(`
    SELECT id, created_at, rowid FROM outbox
    WHERE entity_type = 'usuario' AND entity_id = ? AND status = 'pendiente'
      AND (event_type IN ('contacto_crm_alta', 'contacto_crm_actualizacion', 'contacto_crm_baja')) = ?
    ORDER BY created_at, rowid
  `).all(userId, crm ? 1 : 0) as OrderedOutboxRow[];
}

function consolidationTarget(zohoId: string | null): string | null {
  if (!zohoId) return null;
  try {
    const parsed = JSON.parse(zohoId) as { consolidadoEn?: unknown };
    return typeof parsed.consolidadoEn === "string" ? parsed.consolidadoEn : null;
  } catch {
    return null;
  }
}

function latestNonConsolidatedRow(expedienteId: string): LatestOutboxRow | undefined {
  const rows = getDatabase().prepare(`
    SELECT id, status, zoho_id, last_attempt_at, created_at, rowid
    FROM outbox WHERE expediente_id = ?
    ORDER BY created_at DESC, rowid DESC
  `).all(expedienteId) as LatestOutboxRow[];
  return rows.find((row) => row.status !== "enviado" || !consolidationTarget(row.zoho_id));
}

function latestNonConsolidatedUserRow(userId: string, crm = false): LatestOutboxRow | undefined {
  const rows = getDatabase().prepare(`
    SELECT id, status, zoho_id, last_attempt_at, created_at, rowid
    FROM outbox WHERE entity_type = 'usuario' AND entity_id = ?
      AND (event_type IN ('contacto_crm_alta', 'contacto_crm_actualizacion', 'contacto_crm_baja')) = ?
    ORDER BY created_at DESC, rowid DESC
  `).all(userId, crm ? 1 : 0) as LatestOutboxRow[];
  return rows.find((row) => row.status !== "enviado" || !consolidationTarget(row.zoho_id));
}

function isOlder(row: OrderedOutboxRow, reference: Pick<LatestOutboxRow, "created_at" | "rowid">): boolean {
  return row.created_at < reference.created_at || (row.created_at === reference.created_at && row.rowid < reference.rowid);
}

function isStaleSending(row: Pick<LatestOutboxRow, "status" | "last_attempt_at">): boolean {
  return row.status === "enviando" && row.last_attempt_at !== null &&
    Number.isFinite(Date.parse(row.last_attempt_at)) && Date.now() - Date.parse(row.last_attempt_at) > 120_000;
}

function consolidateRows(rows: OrderedOutboxRow[], targetId: string, lastAttemptAt: string | null): void {
  const marker = JSON.stringify({ consolidadoEn: targetId });
  const update = getDatabase().prepare(`
    UPDATE outbox
    SET status = 'enviado', last_error = NULL, last_attempt_at = ?, zoho_id = ?
    WHERE id = ? AND status = 'pendiente'
  `);
  for (const row of rows) update.run(lastAttemptAt, marker, row.id);
}

async function deliver(id: string): Promise<OutboxRow> {
  const database = getDatabase();
  const claimed = database.prepare(`
    UPDATE outbox SET status = 'enviando', attempts = attempts + 1, last_attempt_at = ?, last_error = NULL
    WHERE id = ? AND status = 'pendiente'
  `).run(new Date().toISOString(), id) as { changes: number };
  let row = readRow(id);
  if (!row) throw new Error("El envío de Zoho no existe.");
  if (Number(claimed.changes) !== 1) return row;

  try {
    const transport = getZohoTransport();
    let zohoId: string;
    if (row.entity_type === "usuario" && isCrmEvent(row.event_type)) {
      zohoId = await sendZohoCrmEvent(row);
      const now = new Date().toISOString();
      database.exec("BEGIN IMMEDIATE");
      try {
        database.prepare("UPDATE outbox SET status = 'enviado', zoho_id = ?, last_error = NULL WHERE id = ?").run(zohoId || null, id);
        database.prepare(`
          UPDATE zoho_crm_contact_sync SET status = ?, last_error = NULL, synced_at = ?, updated_at = ?
          WHERE user_id = ?
        `).run(row.event_type === "contacto_crm_baja" ? "no_aplica" : "sincronizado", now, now, row.entity_id);
        database.exec("COMMIT");
      } catch (error) {
        if (row.entity_type === "usuario" && isCrmEvent(row.event_type) &&
          error instanceof Error && error.message === "CRM_SUPERSEDED") {
          database.prepare("UPDATE outbox SET status = 'pendiente', last_error = NULL WHERE id = ?").run(id);
          const superseded = readRow(id);
          if (!superseded) throw new Error("El envío de Zoho desapareció después de procesarse.");
          return superseded;
        }
        database.exec("ROLLBACK");
        throw error;
      }
    } else if (row.entity_type === "usuario") {
      if (transport !== "api") throw new Error("USER_SYNC_DISABLED");
      zohoId = await sendZohoUserEvent(row);
      const now = new Date().toISOString();
      database.exec("BEGIN IMMEDIATE");
      try {
        database.prepare("UPDATE outbox SET status = 'enviado', zoho_id = ?, last_error = NULL WHERE id = ?").run(zohoId, id);
        if (row.event_type === "usuario_zoho_alta") {
          database.prepare(`
            UPDATE zoho_user_sync SET zoho_user_id = ?, status = 'sincronizado', last_error = NULL,
              synced_at = ?, updated_at = ? WHERE user_id = ?
          `).run(zohoId, now, now, row.entity_id);
        } else {
          database.prepare(`
            UPDATE zoho_user_sync SET status = 'no_aplica', last_error = NULL, updated_at = ?
            WHERE user_id = ?
          `).run(now, row.entity_id);
        }
        database.exec("COMMIT");
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
      if (row.event_type === "usuario_zoho_alta") {
        for (const taskOutboxId of enqueueZohoUserActiveExpedientes(row.entity_id, now)) {
          scheduleZohoDelivery(taskOutboxId);
        }
      }
    } else {
      if (transport === "file") {
        const snapshot = JSON.parse(row.payload_json) as ZohoSnapshot;
        zohoId = await sendToFile(row, snapshot);
      } else if (transport === "api") {
        const snapshot = JSON.parse(row.payload_json) as ZohoSnapshot;
        zohoId = await sendToApi(row, snapshot);
      } else throw new Error("ZOHO_TRANSPORT debe ser file o api.");
      database.prepare("UPDATE outbox SET status = 'enviado', zoho_id = ?, last_error = NULL WHERE id = ?").run(zohoId, id);
    }
  } catch (error) {
    const message = row.entity_type === "usuario"
      ? isCrmEvent(row.event_type) ? safeCrmSyncError(error) : safeUserSyncError(error)
      : error instanceof Error ? error.message : "Error desconocido al enviar a Zoho.";
    database.prepare("UPDATE outbox SET status = 'fallido', last_error = ? WHERE id = ?").run(message.slice(0, 500), id);
    if (row.entity_type === "usuario" && isCrmEvent(row.event_type)) {
      database.prepare(`
        UPDATE zoho_crm_contact_sync SET status = 'error', last_error = ?, updated_at = ? WHERE user_id = ?
      `).run(message, new Date().toISOString(), row.entity_id);
    } else if (row.entity_type === "usuario") {
      database.prepare(`
        UPDATE zoho_user_sync SET status = 'error', last_error = ?, updated_at = ? WHERE user_id = ?
      `).run(message, new Date().toISOString(), row.entity_id);
    }
  }
  row = readRow(id);
  if (!row) throw new Error("El envío de Zoho desapareció después de procesarse.");
  return row;
}

function safeCrmSyncError(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "CRM_SCOPES_MISSING") return "Faltan permisos: reconecta Zoho";
  if (code === "CRM_RATE_LIMIT") return "Zoho limitó las peticiones; reintenta más tarde.";
  if (code === "CRM_AUTH") return "Zoho rechazó la conexión; reconecta Zoho.";
  if (code === "CRM_DISABLED") return "La sincronización de clientes está desactivada.";
  return "No se pudo sincronizar el cliente con Zoho CRM.";
}

function safeUserSyncError(error: unknown): string {
  const code = error instanceof Error ? error.message : "";
  if (code === "USER_SYNC_SCOPES_MISSING") return "Faltan permisos: reconecta Zoho";
  if (code === "USER_SYNC_PLAN_LIMIT") return "Límite de usuarios del plan alcanzado";
  if (code === "USER_SYNC_RATE_LIMIT") return "Zoho limitó las peticiones; reintenta más tarde.";
  if (code === "USER_SYNC_AUTH") return "Zoho rechazó la conexión; reconecta Zoho.";
  if (code === "USER_SYNC_DISABLED") return "La sincronización de Gestores está desactivada.";
  return "No se pudo sincronizar el Gestor con Zoho Projects.";
}

async function drainExpedienteQueue(expedienteId: string, allowRetryFailed = false): Promise<void> {
  while (true) {
    const pending = pendingRows(expedienteId);
    if (pending.length === 0) return;

    const transport = getZohoTransport();
    if (transport === "file") {
      await deliver(pending[0].id);
      continue;
    }

    const latest = latestNonConsolidatedRow(expedienteId);
    if (!latest) return;
    if (latest.status === "enviado") {
      consolidateRows(pending.filter((row) => isOlder(row, latest)), latest.id, latest.last_attempt_at);
      continue;
    }
    if (latest.status === "enviando") {
      if (!isStaleSending(latest)) return;
      getDatabase().prepare("UPDATE outbox SET status = 'pendiente', last_error = NULL WHERE id = ?").run(latest.id);
    } else if (latest.status === "fallido") {
      if (!allowRetryFailed) return;
      getDatabase().prepare("UPDATE outbox SET status = 'pendiente', last_error = NULL WHERE id = ?").run(latest.id);
    }

    const selected = readRow(latest.id);
    if (!selected || selected.status !== "pendiente") continue;
    const olderPending = pendingRows(expedienteId).filter((row) => isOlder(row, latest));
    const result = await deliver(latest.id);
    if (result.status !== "enviado") return;
    consolidateRows(olderPending, latest.id, result.last_attempt_at);
  }
}

async function drainZohoUserQueue(userId: string, allowRetryFailed = false, crm = false): Promise<void> {
  while (true) {
    if (!(crm ? isZohoCrmSyncEnabled() : isZohoManagerSyncEnabled()) || getZohoTransport() !== "api") return;
    const pending = pendingUserRows(userId, crm);
    if (pending.length === 0) return;

    const latest = latestNonConsolidatedUserRow(userId, crm);
    if (!latest) return;
    if (latest.status === "enviado") {
      consolidateRows(pending.filter((row) => isOlder(row, latest)), latest.id, latest.last_attempt_at);
      continue;
    }
    if (latest.status === "enviando") {
      if (!isStaleSending(latest)) return;
      getDatabase().prepare("UPDATE outbox SET status = 'pendiente', last_error = NULL WHERE id = ?").run(latest.id);
    } else if (latest.status === "fallido") {
      if (!allowRetryFailed) return;
      getDatabase().prepare("UPDATE outbox SET status = 'pendiente', last_error = NULL WHERE id = ?").run(latest.id);
    }

    const selected = readRow(latest.id);
    if (!selected || selected.status !== "pendiente") continue;
    const olderPending = pendingUserRows(userId, crm).filter((row) => isOlder(row, latest));
    const result = await deliver(latest.id);
    if (crm && result.status === "pendiente" && latestNonConsolidatedUserRow(userId, true)?.id !== latest.id) continue;
    if (result.status !== "enviado") return;
    consolidateRows(olderPending, latest.id, result.last_attempt_at);
  }
}

function queueExpedienteDelivery(expedienteId: string, allowRetryFailed = false): Promise<void> {
  const previous = deliveryQueues.get(expedienteId) ?? Promise.resolve();
  const next = previous
    .catch((error: unknown) => {
      console.error("Falló una cola previa de Zoho.", error);
    })
    .then(() => drainExpedienteQueue(expedienteId, allowRetryFailed));
  deliveryQueues.set(expedienteId, next);
  const clear = () => {
    if (deliveryQueues.get(expedienteId) === next) deliveryQueues.delete(expedienteId);
  };
  void next.then(clear, clear);
  return next;
}

function queueZohoUserDelivery(userId: string, allowRetryFailed = false, crm = false): Promise<void> {
  const key = `${crm ? "crm" : "usuario"}:${userId}`;
  const previous = deliveryQueues.get(key) ?? Promise.resolve();
  const next = previous
    .catch(() => {
      console.error("Falló una cola previa de Zoho.");
    })
    .then(() => drainZohoUserQueue(userId, allowRetryFailed, crm));
  deliveryQueues.set(key, next);
  const clear = () => {
    if (deliveryQueues.get(key) === next) deliveryQueues.delete(key);
  };
  void next.then(clear, clear);
  return next;
}

export function scheduleZohoDelivery(id: string): void {
  const row = readRow(id);
  if (!row) {
    console.error("No se pudo programar el envío a Zoho: la fila no existe.");
    return;
  }
  const queue = row.entity_type === "usuario"
    ? queueZohoUserDelivery(row.entity_id, false, isCrmEvent(row.event_type))
    : row.expediente_id ? queueExpedienteDelivery(row.expediente_id) : Promise.reject(new Error("La fila de outbox no tiene entidad válida."));
  void queue.catch((error: unknown) => {
    console.error("No se pudo completar el envío a Zoho.", error);
  });
}

export async function retryZohoDelivery(id: string): Promise<OutboxRow> {
  const row = readRow(id);
  if (!row) throw new Error("OUTBOX_NOT_FOUND");
  if (row.status === "enviado") throw new Error("OUTBOX_ALREADY_SENT");
  const now = Date.now();
  const pendingIsStale = row.status === "pendiente" && Number.isFinite(Date.parse(row.created_at)) &&
    now - Date.parse(row.created_at) > 60_000;
  const sendingIsStale = isStaleSending(row);
  if (row.status === "enviando" && !sendingIsStale) throw new Error("OUTBOX_IN_PROGRESS");
  if (row.status === "pendiente" && !pendingIsStale) throw new Error("OUTBOX_IN_PROGRESS");
  getDatabase().prepare("UPDATE outbox SET status = 'pendiente', last_error = NULL WHERE id = ?").run(id);
  if (row.entity_type === "usuario") await queueZohoUserDelivery(row.entity_id, true, isCrmEvent(row.event_type));
  else if (row.expediente_id) await queueExpedienteDelivery(row.expediente_id, true);
  else throw new Error("El envío no tiene una entidad válida.");
  const result = readRow(id);
  if (!result) throw new Error("El envío de Zoho desapareció después de reintentarse.");
  return result;
}
