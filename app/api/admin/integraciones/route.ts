import { NextResponse } from "next/server";
import { assertSameOrigin, auditEvent } from "@/lib/auth";
import { authorizeLocalIntegrationAdmin } from "@/lib/admin/local-integration-auth";
import { readJson, RequestInputError } from "@/lib/http";
import { sendResendTestEmail } from "@/lib/email";
import { canEnableZohoApi, canEnableZohoCrmSync, canEnableZohoManagerSync, getIntegrationValue, getZohoScopeState, hasPlatformZohoManagerSyncConnection, hasServerIntegrationFallback, invalidateIntegrationSettingsCache, isZohoCrmSyncEnabled, isZohoManagerSyncEnabled, setIntegrationSettings, type IntegrationSettingKey } from "@/lib/integrations/settings";
import { clearZohoConnectionCache, exchangeZohoAuthorizationCode, listZohoPortals, listZohoProjects, requiredZohoScopes, testZohoProject, verifyZohoProject } from "@/lib/integrations/zoho";
import { ZOHO_SCOPES } from "@/lib/zoho/scopes";
import { getPublicIntegrationConfiguration } from "@/lib/integrations/public-view";
import { getZohoDashboard } from "@/lib/zoho/outbox";
import { retryZohoDelivery } from "@/lib/zoho/adapter";
import type { AuthUser } from "@/lib/auth";

type AdminAction = Record<string, unknown> & { action?: string; id?: string };

function recordChange(user: AuthUser, fields: string[], eventType = "integracion_actualizada", reason?: string): void {
  auditEvent({
    actorId: user.id,
    actorRole: user.role,
    eventType,
    entityType: "integration_setting",
    entityId: fields.length ? fields.join(",") : null,
    metadata: { fields, ...(reason ? { reason } : {}) },
  });
}

function requiredText(value: unknown, message: string, maximum = 1000): string {
  if (typeof value !== "string" || !value.trim() || value.length > maximum) throw new RequestInputError(message);
  return value.trim();
}

function optionalText(value: unknown, message: string, maximum = 500): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.length > maximum) throw new RequestInputError(message);
  const trimmed = value.trim();
  return trimmed || null;
}

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validSender(value: string): boolean {
  return /^(?:[^<>]{1,100}\s+)?<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>$/.test(value) ||
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function handleAction(user: AuthUser, body: AdminAction): Promise<NextResponse> {
  const action = body.action;
  if (!action && typeof body.id === "string") {
    const result = await retryZohoDelivery(body.id);
    return NextResponse.json({
      id: result.id,
      status: result.status,
      attempts: result.attempts,
      lastError: result.last_error,
      lastAttemptAt: result.last_attempt_at,
    });
  }

  if (action === "zoho_connect") {
    const clientId = requiredText(body.clientId, "El Client ID es obligatorio.", 500);
    const clientSecret = requiredText(body.clientSecret, "El Client Secret es obligatorio.", 1000);
    const code = requiredText(body.code, "El código de Self Client es obligatorio.", 3000);
    const dataCenter = requiredText(body.dataCenter, "El centro de datos es obligatorio.", 10).toLowerCase();
    const exchange = await exchangeZohoAuthorizationCode({ clientId, clientSecret, code, dataCenter });
    setIntegrationSettings({
      zoho_client_id: clientId,
      zoho_client_secret: clientSecret,
      zoho_refresh_token: exchange.refreshToken,
      zoho_dc: dataCenter,
      zoho_scopes: JSON.stringify({
        requestedScopes: [...requiredZohoScopes()],
        grantedScopes: exchange.scopes,
        testConfirmedScopes: [],
        scopeReported: exchange.scopeReported,
      }),
      zoho_portal_id: null,
      zoho_project_id: null,
      zoho_portal_name: null,
      zoho_project_name: null,
      zoho_manager_sync_enabled: "false",
      zoho_crm_sync_enabled: "false",
      zoho_server_fallback_notice: null,
    }, user.id);
    clearZohoConnectionCache();
    recordChange(user, ["zoho_client_id", "zoho_client_secret", "zoho_refresh_token", "zoho_dc", "zoho_scopes", "zoho_manager_sync_enabled", "zoho_crm_sync_enabled", "zoho_server_fallback_notice"], "integracion_actualizada");
    return NextResponse.json({
      connected: true,
      scopes: exchange.scopes,
      scopesConfirmed: exchange.scopeReported && ZOHO_SCOPES.every((scope) => exchange.scopes.includes(scope)),
    });
  }

  if (action === "zoho_portals") {
    return NextResponse.json({ portals: await listZohoPortals() });
  }

  if (action === "zoho_projects") {
    const portalId = requiredText(body.portalId, "El portal seleccionado no es válido.", 128);
    return NextResponse.json({ projects: await listZohoProjects(portalId) });
  }

  if (action === "zoho_select_project" || action === "zoho_test") {
    const portalId = requiredText(body.portalId, "Selecciona un portal de Zoho.", 128);
    const projectId = requiredText(body.projectId, "Selecciona un proyecto de Zoho.", 128);
    const connection = action === "zoho_test"
      ? await testZohoProject(portalId, projectId)
      : await verifyZohoProject(portalId, projectId);
    const updates: Partial<Record<IntegrationSettingKey, string | null>> = {
      zoho_portal_id: connection.portal.id,
      zoho_project_id: connection.project.id,
      zoho_portal_name: connection.portal.name,
      zoho_project_name: connection.project.name,
    };
    const scopeState = getZohoScopeState();
    const fields = ["zoho_portal_id", "zoho_project_id", "zoho_portal_name", "zoho_project_name"];
    if (action === "zoho_test" && !scopeState.scopeReported) {
      updates.zoho_scopes = JSON.stringify({
        ...scopeState,
        testConfirmedScopes: [...new Set([...scopeState.testConfirmedScopes, ZOHO_SCOPES[0], ZOHO_SCOPES[1]])],
      });
      fields.push("zoho_scopes");
    }
    setIntegrationSettings(updates, user.id);
    recordChange(user, fields,
      action === "zoho_test" ? "integracion_prueba_conexion" : "integracion_actualizada");
    return NextResponse.json({
      connected: true,
      portal: connection.portal.name,
      project: connection.project.name,
      scopeConfirmation: action === "zoho_test" && !scopeState.scopeReported ? "tested" : "reported",
    });
  }

  if (action === "zoho_transport") {
    const transport = requiredText(body.transport, "El transporte de Zoho no es válido.", 10);
    if (transport !== "file" && transport !== "api") throw new RequestInputError("El transporte de Zoho no es válido.");
    if (transport === "api") {
      if (body.confirmed !== true) throw new RequestInputError("Confirma el cambio al transporte API.");
      const scopeState = getZohoScopeState();
      if (!canEnableZohoApi()) {
        if (scopeState.scopeReported) {
          const missing = ZOHO_SCOPES.filter((scope) => !scopeState.grantedScopes.includes(scope));
          throw new RequestInputError(`Zoho no concedió los permisos necesarios: ${missing.join(", ")}.`);
        }
        throw new RequestInputError("Zoho no informó los permisos; primero prueba la conexión del proyecto.");
      }
      if (!getIntegrationValue("zoho_portal_id") || !getIntegrationValue("zoho_project_id")) {
        throw new RequestInputError("Prueba y selecciona un portal y proyecto antes de activar la API.");
      }
    }
    const disableManagerSync = transport === "file" && isZohoManagerSyncEnabled();
    const disableCrmSync = transport === "file" && isZohoCrmSyncEnabled();
    setIntegrationSettings({
      zoho_transport: transport,
      ...(disableManagerSync ? { zoho_manager_sync_enabled: "false" } : {}),
      ...(disableCrmSync ? { zoho_crm_sync_enabled: "false" } : {}),
    }, user.id);
    recordChange(user, ["zoho_transport", ...(disableManagerSync ? ["zoho_manager_sync_enabled"] : []), ...(disableCrmSync ? ["zoho_crm_sync_enabled"] : [])]);
    return NextResponse.json({ transport });
  }

  if (action === "zoho_manager_sync") {
    if (typeof body.enabled !== "boolean") throw new RequestInputError("El estado de sincronización de Gestores no es válido.");
    if (body.enabled) {
      if (!canEnableZohoManagerSync()) throw new RequestInputError("Faltan permisos: reconecta Zoho");
      if (!hasPlatformZohoManagerSyncConnection()) {
        throw new RequestInputError("Configura Zoho desde Integraciones antes de sincronizar Gestores.");
      }
      if (getIntegrationValue("zoho_transport") !== "api") {
        throw new RequestInputError("Activa el transporte API de Zoho antes de sincronizar Gestores.");
      }
      if (!getIntegrationValue("zoho_portal_id") || !getIntegrationValue("zoho_project_id")) {
        throw new RequestInputError("Prueba y selecciona un portal y proyecto antes de sincronizar Gestores.");
      }
    }
    setIntegrationSettings({ zoho_manager_sync_enabled: body.enabled ? "true" : "false" }, user.id);
    recordChange(user, ["zoho_manager_sync_enabled"], "zoho_sincronizacion_gestores_actualizada");
    return NextResponse.json({ enabled: body.enabled });
  }

  if (action === "zoho_crm_sync") {
    if (typeof body.enabled !== "boolean") throw new RequestInputError("El estado de sincronización de clientes no es válido.");
    if (body.enabled) {
      if (!canEnableZohoCrmSync()) throw new RequestInputError("Faltan permisos: reconecta Zoho");
      if (!hasPlatformZohoManagerSyncConnection() || getIntegrationValue("zoho_transport") !== "api") {
        throw new RequestInputError("Configura Zoho desde Integraciones y activa el transporte API antes de sincronizar clientes.");
      }
    }
    setIntegrationSettings({ zoho_crm_sync_enabled: body.enabled ? "true" : "false" }, user.id);
    recordChange(user, ["zoho_crm_sync_enabled"], "zoho_sincronizacion_clientes_actualizada");
    return NextResponse.json({ enabled: body.enabled });
  }

  if (action === "zoho_disconnect") {
    if (body.confirmed !== true) throw new RequestInputError("Confirma la desconexión de Zoho.");
    const reason = requiredText(body.reason, "Selecciona el motivo de desconexión.", 40);
    if (!["rotacion", "mantenimiento", "cuenta_desconectada", "otro"].includes(reason)) {
      throw new RequestInputError("El motivo de desconexión no es válido.");
    }
    const fields: IntegrationSettingKey[] = [
      "zoho_client_id", "zoho_client_secret", "zoho_refresh_token", "zoho_dc",
      "zoho_portal_id", "zoho_project_id", "zoho_portal_name", "zoho_project_name", "zoho_scopes",
    ];
    const serverFallbackPresent = hasServerIntegrationFallback(["zoho_client_id", "zoho_client_secret", "zoho_refresh_token"]);
    setIntegrationSettings({
      ...Object.fromEntries(fields.map((field) => [field, null])),
      zoho_server_fallback_notice: serverFallbackPresent ? "true" : null,
      zoho_transport: "file",
      zoho_manager_sync_enabled: "false",
      zoho_crm_sync_enabled: "false",
    } as Partial<Record<IntegrationSettingKey, string | null>>, user.id);
    clearZohoConnectionCache();
    recordChange(user, [...fields, "zoho_transport", "zoho_manager_sync_enabled", "zoho_crm_sync_enabled", "zoho_server_fallback_notice"], "integracion_desconectada", reason);
    return NextResponse.json({
      disconnected: true,
      serverFallbackPresent,
    });
  }

  if (action === "resend_save") {
    const updates: Partial<Record<IntegrationSettingKey, string | null>> = {};
    const fields: string[] = [];
    const apiKey = optionalText(body.apiKey, "La clave de Resend no es válida.", 1000);
    const from = optionalText(body.from, "El remitente no es válido.", 200);
    const testTo = optionalText(body.testTo, "El correo de prueba no es válido.", 200);
    if (apiKey) {
      updates.resend_api_key = apiKey;
      fields.push("resend_api_key");
    }
    if (from) {
      if (!validSender(from)) throw new RequestInputError("Escribe un remitente de correo válido.");
      updates.email_from = from;
      fields.push("email_from");
    }
    if (testTo) {
      if (!validEmail(testTo)) throw new RequestInputError("Escribe un correo de prueba válido.");
      updates.email_test_to = testTo;
      fields.push("email_test_to");
    }
    if (!fields.length) throw new RequestInputError("Escribe al menos un dato para guardar.");
    updates.resend_server_fallback_notice = null;
    fields.push("resend_server_fallback_notice");
    setIntegrationSettings(updates, user.id);
    recordChange(user, fields);
    return NextResponse.json({ saved: true, fields });
  }

  if (action === "resend_transport") {
    const transport = requiredText(body.transport, "El transporte de correo no es válido.", 10);
    if (transport !== "file" && transport !== "resend") throw new RequestInputError("El transporte de correo no es válido.");
    if (transport === "resend") {
      if (body.confirmed !== true) throw new RequestInputError("Confirma el cambio al transporte Resend.");
      if (!getIntegrationValue("resend_api_key") || !getIntegrationValue("email_from")) {
        throw new RequestInputError("Configura la clave de Resend y el remitente antes de activar el transporte.");
      }
    }
    setIntegrationSettings({ email_transport: transport }, user.id);
    recordChange(user, ["email_transport"]);
    return NextResponse.json({ transport });
  }

  if (action === "resend_test") {
    const to = getIntegrationValue("email_test_to");
    if (!to || !validEmail(to)) throw new RequestInputError("Guarda primero un correo de prueba válido.");
    await sendResendTestEmail(to);
    recordChange(user, [], "resend_prueba_conexion");
    return NextResponse.json({ sent: true });
  }

  if (action === "resend_clear") {
    if (body.confirmed !== true) throw new RequestInputError("Confirma la limpieza de la configuración de plataforma.");
    const fields: IntegrationSettingKey[] = ["resend_api_key", "email_from", "email_test_to"];
    const serverFallbackPresent = hasServerIntegrationFallback(["resend_api_key", "email_from", "email_test_to"]);
    setIntegrationSettings({
      ...Object.fromEntries(fields.map((field) => [field, null])),
      resend_server_fallback_notice: serverFallbackPresent ? "true" : null,
    } as Partial<Record<IntegrationSettingKey, string | null>>, user.id);
    recordChange(user, [...fields, "resend_server_fallback_notice"], "integracion_desconectada", "limpieza_plataforma");
    return NextResponse.json({
      cleared: true,
      serverFallbackPresent,
    });
  }

  return NextResponse.json({ error: "La acción de integración no es válida." }, { status: 400 });
}

export async function GET() {
  try {
    const authorization = await authorizeLocalIntegrationAdmin({ requireRecentMfa: false });
    if (authorization.response) return authorization.response;
    invalidateIntegrationSettingsCache();
    return NextResponse.json({ ...getZohoDashboard(), configuration: getPublicIntegrationConfiguration() });
  } catch (error) {
    console.error("No fue posible consultar las integraciones.");
    return NextResponse.json({ error: error instanceof Error ? error.message : "No fue posible consultar las integraciones." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const initialAuthorization = await authorizeLocalIntegrationAdmin({ requireRecentMfa: false });
    if (initialAuthorization.response) return initialAuthorization.response;
    const body = await readJson<AdminAction>(request);
    const requiresRecentMfa = Boolean(body.action);
    const authorization = await authorizeLocalIntegrationAdmin({
      requireRecentMfa: requiresRecentMfa,
      code: body.oneAuthCode ?? body.mfaCode,
    });
    if (authorization.response) return authorization.response;
    invalidateIntegrationSettingsCache();
    return await handleAction(authorization.user!, body);
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof RequestInputError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof Error && error.message === "OUTBOX_NOT_FOUND") return NextResponse.json({ error: "El envío no existe." }, { status: 404 });
    if (error instanceof Error && ["OUTBOX_ALREADY_SENT", "OUTBOX_IN_PROGRESS"].includes(error.message)) return NextResponse.json({ error: "El envío ya está enviado o en proceso." }, { status: 409 });
    if (error instanceof Error) return NextResponse.json({ error: error.message }, { status: 502 });
    console.error("Falló una operación administrativa de integración.");
    return NextResponse.json({ error: "No fue posible completar la operación de integración." }, { status: 500 });
  }
}
