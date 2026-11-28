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
    requiredScopes: string[];
  };
  resend: {
    transport: "file" | "resend";
    apiKey: PublicSettingStatus;
    from: string | null;
    testTo: string | null;
  };
};
