import "server-only";

import type { PublicIntegrationConfiguration, PublicSettingStatus } from "./public-types";
import { canEnableZohoApi, getIntegrationSetting, getIntegrationValue, getEmailTransport, getZohoScopeState, getZohoTransport } from "./settings";
import { requiredZohoScopes } from "./zoho";

function status(key: Parameters<typeof getIntegrationSetting>[0]): PublicSettingStatus {
  const setting = getIntegrationSetting(key);
  return {
    configured: Boolean(setting.value),
    source: setting.source,
    updatedAt: setting.updatedAt,
    updatedBy: setting.updatedBy,
  };
}

export function getPublicIntegrationConfiguration(): PublicIntegrationConfiguration {
  const portalId = getIntegrationValue("zoho_portal_id");
  const projectId = getIntegrationValue("zoho_project_id");
  const portalName = getIntegrationValue("zoho_portal_name");
  const projectName = getIntegrationValue("zoho_project_name");
  const zohoScopes = getZohoScopeState();
  const scopeStatus = !status("zoho_refresh_token").configured
    ? "not_configured"
    : zohoScopes.scopeReported
      ? "reported"
      : zohoScopes.testConfirmedScopes.length > 0
        ? "tested"
        : "unreported";
  return {
    zoho: {
      transport: getZohoTransport(),
      clientId: status("zoho_client_id"),
      clientSecret: status("zoho_client_secret"),
      refreshToken: status("zoho_refresh_token"),
      dataCenter: getIntegrationValue("zoho_dc") ?? "com",
      portal: portalName ? { name: portalName, id: portalId ? `••••${portalId.slice(-4)}` : null } : null,
      project: projectName ? { name: projectName, id: projectId ? `••••${projectId.slice(-4)}` : null } : null,
      scopes: zohoScopes.scopeReported ? zohoScopes.grantedScopes : zohoScopes.requestedScopes,
      confirmedScopes: zohoScopes.scopeReported ? zohoScopes.grantedScopes : zohoScopes.testConfirmedScopes,
      requiredScopes: [...requiredZohoScopes()],
      scopeStatus,
      canEnableApi: canEnableZohoApi(),
    },
    resend: {
      transport: getEmailTransport(),
      apiKey: status("resend_api_key"),
      from: getIntegrationValue("email_from"),
      testTo: getIntegrationValue("email_test_to"),
    },
  };
}
