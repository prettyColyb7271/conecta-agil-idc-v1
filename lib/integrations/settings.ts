import "server-only";

import { getAppMode } from "@/lib/adapters/config";
import { getDatabase } from "@/lib/db/sqlite";
import { ZOHO_SCOPES, ZOHO_USER_SYNC_SCOPES, ZOHO_CRM_CONTACT_SCOPES, ZOHO_ALL_SCOPES } from "@/lib/zoho/scopes";
import { decryptIntegrationValue, encryptIntegrationValue, integrationEncryptionKeyFromEnvironment, INTEGRATION_SECRET_KEYS } from "./crypto";

export const INTEGRATION_SETTING_KEYS = [
  "zoho_client_id",
  "zoho_client_secret",
  "zoho_refresh_token",
  "zoho_dc",
  "zoho_portal_id",
  "zoho_project_id",
  "zoho_portal_name",
  "zoho_project_name",
  "zoho_scopes",
  "zoho_transport",
  "zoho_manager_sync_enabled",
  "zoho_crm_sync_enabled",
  "zoho_accounts_url",
  "zoho_projects_api_url",
  "zoho_server_fallback_notice",
  "email_transport",
  "email_from",
  "email_test_to",
  "resend_api_url",
  "resend_api_key",
  "resend_server_fallback_notice",
  "storage_backup_directory",
] as const;

export type IntegrationSettingKey = (typeof INTEGRATION_SETTING_KEYS)[number];
export type IntegrationSettingSource = "platform" | "server" | "none";
export type IntegrationSetting = {
  value: string | null;
  source: IntegrationSettingSource;
  updatedAt: string | null;
  updatedBy: string | null;
};
export type ZohoScopeState = {
  requestedScopes: string[];
  grantedScopes: string[];
  testConfirmedScopes: string[];
  scopeReported: boolean;
};

type StoredSetting = {
  value: string;
  updated_at: string;
  updated_by_name: string | null;
};

const SECRET_KEYS = new Set<IntegrationSettingKey>(INTEGRATION_SECRET_KEYS);

const ENVIRONMENT_KEYS: Partial<Record<IntegrationSettingKey, string>> = {
  zoho_client_id: "ZOHO_CLIENT_ID",
  zoho_client_secret: "ZOHO_CLIENT_SECRET",
  zoho_refresh_token: "ZOHO_REFRESH_TOKEN",
  zoho_dc: "ZOHO_DC",
  zoho_portal_id: "ZOHO_PORTAL_ID",
  zoho_project_id: "ZOHO_PROJECT_ID",
  zoho_transport: "ZOHO_TRANSPORT",
  zoho_accounts_url: "ZOHO_ACCOUNTS_URL",
  zoho_projects_api_url: "ZOHO_PROJECTS_API_URL",
  email_transport: "EMAIL_TRANSPORT",
  email_from: "EMAIL_FROM",
  email_test_to: "EMAIL_TEST_TO",
  resend_api_url: "RESEND_API_URL",
  resend_api_key: "RESEND_API_KEY",
};

const cache = new Map<IntegrationSettingKey, IntegrationSetting>();

function isSettingKey(value: string): value is IntegrationSettingKey {
  return (INTEGRATION_SETTING_KEYS as readonly string[]).includes(value);
}

export function getIntegrationSetting(key: IntegrationSettingKey): IntegrationSetting {
  const cached = cache.get(key);
  if (cached) return cached;

  const row = getAppMode() === "local" ? getDatabase().prepare(`
    SELECT s.value, s.updated_at, u.display_name AS updated_by_name
    FROM integration_settings s
    LEFT JOIN users u ON u.id = s.updated_by
    WHERE s.key = ?
  `).get(key) as StoredSetting | undefined : undefined;
  if (row) {
    let value = row.value;
    if (SECRET_KEYS.has(key)) {
      const encryptionKey = integrationEncryptionKeyFromEnvironment();
      try {
        value = decryptIntegrationValue(key, row.value, encryptionKey);
      } finally {
        encryptionKey.fill(0);
      }
    }
    const result = { value, source: "platform" as const, updatedAt: row.updated_at, updatedBy: row.updated_by_name };
    cache.set(key, result);
    return result;
  }

  const envKey = ENVIRONMENT_KEYS[key];
  const value = envKey ? process.env[envKey]?.trim() || null : null;
  const result = { value, source: value === null ? "none" as const : "server" as const, updatedAt: null, updatedBy: null };
  cache.set(key, result);
  return result;
}

export function getIntegrationValue(key: IntegrationSettingKey): string | null {
  return getIntegrationSetting(key).value;
}

export function hasServerIntegrationFallback(keys: IntegrationSettingKey[]): boolean {
  return keys.some((key) => {
    const envKey = ENVIRONMENT_KEYS[key];
    return Boolean(envKey && process.env[envKey]?.trim());
  });
}

export function invalidateIntegrationSettingsCache(): void {
  cache.clear();
}

export function setIntegrationSettings(
  updates: Partial<Record<IntegrationSettingKey, string | null>>,
  actorId: string,
): void {
  const database = getDatabase();
  const update = database.prepare(`
    INSERT INTO integration_settings (key, value, updated_by, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at
  `);
  const remove = database.prepare("DELETE FROM integration_settings WHERE key = ?");
  const encryptionKey = integrationEncryptionKeyFromEnvironment();
  const now = new Date().toISOString();
  database.exec("BEGIN IMMEDIATE");
  try {
    for (const [rawKey, rawValue] of Object.entries(updates)) {
      if (!isSettingKey(rawKey)) throw new Error("Configuración de integración no reconocida.");
      if (rawValue === null) {
        remove.run(rawKey);
        continue;
      }
      if (typeof rawValue !== "string" || rawValue.length === 0) throw new Error("El valor de configuración no puede estar vacío.");
      const value = SECRET_KEYS.has(rawKey)
        ? encryptIntegrationValue(rawKey, rawValue, encryptionKey)
        : rawValue;
      update.run(rawKey, value, actorId, now);
    }
    database.exec("COMMIT");
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  } finally {
    encryptionKey.fill(0);
  }
  invalidateIntegrationSettingsCache();
}

export function isIntegrationSecret(key: IntegrationSettingKey): boolean {
  return SECRET_KEYS.has(key);
}

export function getZohoTransport(): "file" | "api" {
  const value = (getIntegrationValue("zoho_transport") ?? "file").toLowerCase();
  if (value !== "file" && value !== "api") throw new Error("El transporte de Zoho configurado no es válido.");
  return value;
}

export function getEmailTransport(): "file" | "resend" {
  const value = (getIntegrationValue("email_transport") ?? "file").toLowerCase();
  if (value !== "file" && value !== "resend") throw new Error("El transporte de correo configurado no es válido.");
  return value;
}

function parseZohoScopeList(value: unknown): string[] {
  const allowedScopes = new Set<string>(ZOHO_ALL_SCOPES);
  if (!Array.isArray(value) || value.some((scope) => typeof scope !== "string" || !allowedScopes.has(scope))) {
    throw new Error("Los permisos concedidos de Zoho no se pudieron leer; reconecta la integración.");
  }
  return [...new Set(value)];
}

export function getZohoScopeState(): ZohoScopeState {
  const value = getIntegrationValue("zoho_scopes");
  if (!value) {
    return { requestedScopes: [...ZOHO_ALL_SCOPES], grantedScopes: [], testConfirmedScopes: [], scopeReported: false };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("Los permisos concedidos de Zoho no se pudieron leer; reconecta la integración.");
  }
  if (Array.isArray(parsed)) {
    const grantedScopes = parseZohoScopeList(parsed);
    return {
      requestedScopes: [...ZOHO_ALL_SCOPES],
      grantedScopes,
      testConfirmedScopes: [],
      scopeReported: grantedScopes.length > 0,
    };
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Los permisos concedidos de Zoho no se pudieron leer; reconecta la integración.");
  }
  const state = parsed as Record<string, unknown>;
  if (typeof state.scopeReported !== "boolean") {
    throw new Error("Los permisos concedidos de Zoho no se pudieron leer; reconecta la integración.");
  }
  return {
    requestedScopes: parseZohoScopeList(state.requestedScopes),
    grantedScopes: parseZohoScopeList(state.grantedScopes),
    testConfirmedScopes: parseZohoScopeList(state.testConfirmedScopes),
    scopeReported: state.scopeReported,
  };
}

export function getZohoGrantedScopes(): string[] {
  return getZohoScopeState().grantedScopes;
}

export function canEnableZohoApi(): boolean {
  const state = getZohoScopeState();
  if (state.scopeReported) {
    return ZOHO_SCOPES.every((scope) => state.grantedScopes.includes(scope));
  }
  const projectReadScopes = [ZOHO_SCOPES[0], ZOHO_SCOPES[1]];
  return projectReadScopes.every((scope) => state.testConfirmedScopes.includes(scope));
}

export function canEnableZohoManagerSync(): boolean {
  const state = getZohoScopeState();
  return state.scopeReported &&
    ZOHO_USER_SYNC_SCOPES.every((scope) => state.grantedScopes.includes(scope));
}

export function isZohoManagerSyncEnabled(): boolean {
  return getIntegrationValue("zoho_manager_sync_enabled") === "true";
}

export function canEnableZohoCrmSync(): boolean {
  const state = getZohoScopeState();
  const confirmed = state.scopeReported ? state.grantedScopes : state.testConfirmedScopes;
  return ZOHO_CRM_CONTACT_SCOPES.every((scope) => confirmed.includes(scope));
}

export function isZohoCrmSyncEnabled(): boolean {
  return getIntegrationValue("zoho_crm_sync_enabled") === "true";
}

export function hasPlatformZohoManagerSyncConnection(): boolean {
  const keys = [
    "zoho_client_id",
    "zoho_client_secret",
    "zoho_refresh_token",
    "zoho_dc",
    "zoho_portal_id",
    "zoho_project_id",
    "zoho_scopes",
    "zoho_transport",
  ] satisfies IntegrationSettingKey[];
  return keys.every((key) => getIntegrationSetting(key).source === "platform");
}
