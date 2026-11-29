export type PublicSettingStatus = {
  configured: boolean;
  source: "platform" | "server" | "none";
  updatedAt: string | null;
  updatedBy: string | null;
};

export type PublicIntegrationConfiguration = {
  zoho: {
    transport: "file" | "api";
    clientId: PublicSettingStatus;
    clientSecret: PublicSettingStatus;
    refreshToken: PublicSettingStatus;
    dataCenter: string;
    portal: { name: string | null; id: string | null } | null;
    project: { name: string | null; id: string | null } | null;
    scopes: string[];
    confirmedScopes: string[];
    requiredScopes: string[];
    scopeStatus: "not_configured" | "server_only" | "reported" | "unreported" | "tested";
    canEnableApi: boolean;
    managerSyncEnabled: boolean;
    canEnableManagerSync: boolean;
    crmSyncEnabled: boolean;
    canEnableCrmSync: boolean;
    serverOnly: boolean;
    serverFallbackWarning: boolean;
  };
  resend: {
    transport: "file" | "resend";
    apiKey: PublicSettingStatus;
    from: string | null;
    testTo: string | null;
    serverFallbackWarning: boolean;
  };
};
