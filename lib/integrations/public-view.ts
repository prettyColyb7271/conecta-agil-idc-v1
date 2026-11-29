import "server-only";

import type { PublicIntegrationConfiguration, PublicSettingStatus } from "./public-types";
import { canEnableZohoApi, canEnableZohoCrmSync, canEnableZohoManagerSync, getIntegrationSetting, getIntegrationValue, getEmailTransport, getZohoScopeState, getZohoTransport, invalidateIntegrationSettingsCache, isZohoCrmSyncEnabled, isZohoManagerSyncEnabled } from "./settings";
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
  invalidateIntegrationSettingsCache();
  const portalId = getIntegrationValue("zoho_portal_id");
  const projectId = getIntegrationValue("zoho_project_id");
  const portalName = getIntegrationValue("zoho_portal_name");
  const projectName = getIntegrationValue("zoho_project_name");
  const zohoScopes = getZohoScopeState();
  const zohoClientId = status("zoho_client_id");
  const zohoClientSecret = status("zoho_client_secret");
  const zohoRefreshToken = status("zoho_refresh_token");
  const zohoCredentialStatuses = [zohoClientId, zohoClientSecret, zohoRefreshToken];
  const zohoServerCredentialsPresent = zohoCredentialStatuses.some((setting) => setting.source === "server");
  const zohoServerOnly = zohoServerCredentialsPresent &&
    !zohoCredentialStatuses.some((setting) => setting.source === "platform");
  const resendApiKey = status("resend_api_key");
  const resendServerFallbackPresent = [
    resendApiKey,
    status("email_from"),
    status("email_test_to"),
  ].some((setting) => setting.source === "server");
  const scopeStatus = zohoServerOnly
    ? "server_only"
    : !zohoRefreshToken.configured
    ? "not_configured"
    : zohoScopes.scopeReported
      ? "reported"
      : zohoScopes.testConfirmedScopes.length > 0
        ? "tested"
        : "unreported";
  return {
    zoho: {
      transport: getZohoTransport(),
      clientId: zohoClientId,
      clientSecret: zohoClientSecret,
      refreshToken: zohoRefreshToken,
      dataCenter: getIntegrationValue("zoho_dc") ?? "com",
      portal: portalName ? { name: portalName, id: portalId ? `••••${portalId.slice(-4)}` : null } : null,
      project: projectName ? { name: projectName, id: projectId ? `••••${projectId.slice(-4)}` : null } : null,
      scopes: zohoScopes.scopeReported ? zohoScopes.grantedScopes : zohoScopes.requestedScopes,
      confirmedScopes: zohoScopes.scopeReported ? zohoScopes.grantedScopes : zohoScopes.testConfirmedScopes,
      requiredScopes: [...requiredZohoScopes()],
      scopeStatus,
      canEnableApi: canEnableZohoApi(),
      managerSyncEnabled: isZohoManagerSyncEnabled(),
      canEnableManagerSync: canEnableZohoManagerSync(),
      crmSyncEnabled: isZohoCrmSyncEnabled(),
      canEnableCrmSync: canEnableZohoCrmSync(),
      serverOnly: zohoServerOnly,
      serverFallbackWarning: getIntegrationValue("zoho_server_fallback_notice") === "true" && zohoServerCredentialsPresent,
    },
    resend: {
      transport: getEmailTransport(),
      apiKey: resendApiKey,
      from: getIntegrationValue("email_from"),
      testTo: getIntegrationValue("email_test_to"),
      serverFallbackWarning: getIntegrationValue("resend_server_fallback_notice") === "true" && resendServerFallbackPresent,
    },
  };
}
