import "server-only";

import type { PublicIntegrationConfiguration, PublicSettingStatus } from "./public-types";
import { getIntegrationSetting, getIntegrationValue, getEmailTransport, getZohoGrantedScopes, getZohoTransport } from "./settings";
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
  return {
    zoho: {
      transport: getZohoTransport(),
      clientId: status("zoho_client_id"),
      clientSecret: status("zoho_client_secret"),
      refreshToken: status("zoho_refresh_token"),
      dataCenter: getIntegrationValue("zoho_dc") ?? "com",
      portal: portalName ? { name: portalName, id: portalId ? `••••${portalId.slice(-4)}` : null } : null,
      project: projectName ? { name: projectName, id: projectId ? `••••${projectId.slice(-4)}` : null } : null,
      scopes: getZohoGrantedScopes(),
      requiredScopes: [...requiredZohoScopes()],
    },
    resend: {
      transport: getEmailTransport(),
      apiKey: status("resend_api_key"),
      from: getIntegrationValue("email_from"),
      testTo: getIntegrationValue("email_test_to"),
    },
  };
}
