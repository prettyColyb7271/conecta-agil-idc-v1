import "server-only";

import { getIntegrationValue } from "./settings";
import { ZOHO_ALL_SCOPES } from "@/lib/zoho/scopes";
import { clearZohoAccessTokenCache, getZohoAccessToken, zohoDataCenterDomain } from "@/lib/zoho/adapter";

export type ZohoOption = { id: string; name: string };

export function zohoAccountsRoot(dataCenter?: string): string {
  return getIntegrationValue("zoho_accounts_url")?.trim().replace(/\/+$/, "") ||
    `https://accounts.zoho.${zohoDataCenterDomain(dataCenter)}`;
}

function projectsApiRoot(): string {
  return getIntegrationValue("zoho_projects_api_url")?.trim().replace(/\/+$/, "") ||
    `https://projectsapi.zoho.${zohoDataCenterDomain()}`;
}

function safeOptions(payload: unknown, key: "portals" | "projects"): ZohoOption[] {
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as Record<string, unknown>)[key])) {
    throw new Error(`Zoho no devolvió una lista válida de ${key === "portals" ? "portales" : "proyectos"}.`);
  }
  const items = (payload as Record<string, unknown>)[key] as unknown[];
  return items.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const idValue = record.id_string ?? record.id ?? record.portal_id ?? record.project_id;
    const nameValue = record.name ?? record.portal_name ?? record.project_name;
    const id = typeof idValue === "number" && Number.isSafeInteger(idValue) ? String(idValue) : idValue;
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id) || typeof nameValue !== "string" || !nameValue.trim()) return [];
    return [{ id, name: nameValue.trim().slice(0, 160) }];
  });
}

async function fetchZohoJson(url: string, token: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  } catch {
    throw new Error("No se pudo conectar con Zoho Projects.");
  }
  if (response.status === 401) throw new Error("Zoho rechazó la sesión; reconecta la integración.");
  if (response.status === 429) throw new Error("Zoho limitó las peticiones; inténtalo más tarde.");
  if (!response.ok) throw new Error(`Zoho Projects rechazó la solicitud (HTTP ${response.status}).`);
  return response.json();
}

export async function exchangeZohoAuthorizationCode(input: {
  clientId: string;
  clientSecret: string;
  code: string;
  dataCenter: string;
}): Promise<{ refreshToken: string; scopes: string[]; scopeReported: boolean }> {
  zohoDataCenterDomain(input.dataCenter);
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: input.clientId,
    client_secret: input.clientSecret,
    code: input.code,
  });
  let response: Response;
  try {
    response = await fetch(`${zohoAccountsRoot(input.dataCenter)}/oauth/v2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
  } catch {
    throw new Error("No se pudo conectar con el servicio OAuth de Zoho.");
  }
  if (!response.ok) throw new Error(`Zoho no pudo intercambiar el código (HTTP ${response.status}).`);
  const result = await response.json() as { refresh_token?: unknown; scope?: unknown };
  if (typeof result.refresh_token !== "string" || !result.refresh_token) {
    throw new Error("Zoho no devolvió un token de renovación.");
  }
  const scopes = typeof result.scope === "string"
    ? result.scope.split(/[,\s]+/).map((scope) => scope.trim()).filter((scope) => (ZOHO_ALL_SCOPES as readonly string[]).includes(scope))
    : [];
  return { refreshToken: result.refresh_token, scopes, scopeReported: Object.hasOwn(result, "scope") };
}

export async function listZohoPortals(): Promise<ZohoOption[]> {
  const token = await getZohoAccessToken();
  return safeOptions(await fetchZohoJson(`${projectsApiRoot()}/restapi/portals/`, token), "portals");
}

export async function listZohoProjects(portalId: string): Promise<ZohoOption[]> {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(portalId)) throw new Error("El portal seleccionado no es válido.");
  const token = await getZohoAccessToken();
  const url = `${projectsApiRoot()}/restapi/portal/${encodeURIComponent(portalId)}/projects/`;
  return safeOptions(await fetchZohoJson(url, token), "projects");
}

export async function verifyZohoProject(portalId: string, projectId: string): Promise<{ portal: ZohoOption; project: ZohoOption }> {
  const portals = await listZohoPortals();
  const portal = portals.find((item) => item.id === portalId);
  if (!portal) throw new Error("El portal ya no está disponible para esta cuenta.");
  const projects = await listZohoProjects(portalId);
  const project = projects.find((item) => item.id === projectId);
  if (!project) throw new Error("El proyecto no pertenece al portal seleccionado.");
  return { portal, project };
}

export async function testZohoProject(portalId: string, projectId: string): Promise<{ portal: ZohoOption; project: ZohoOption }> {
  const selected = await verifyZohoProject(portalId, projectId);
  const token = await getZohoAccessToken();
  const url = `${projectsApiRoot()}/restapi/portal/${encodeURIComponent(portalId)}/projects/${encodeURIComponent(projectId)}/`;
  const payload = await fetchZohoJson(url, token);
  const projectPayload = payload && typeof payload === "object"
    ? (payload as Record<string, unknown>).project ?? (payload as Record<string, unknown>).projects ?? payload
    : payload;
  const project = safeOptions({ projects: Array.isArray(projectPayload) ? projectPayload : [projectPayload] }, "projects")
    .find((item) => item.id === projectId);
  if (!project) throw new Error("Zoho no confirmó el proyecto seleccionado.");
  return { portal: selected.portal, project };
}

export function clearZohoConnectionCache(): void {
  clearZohoAccessTokenCache();
}

export function requiredZohoScopes(): readonly string[] {
  return ZOHO_ALL_SCOPES;
}
