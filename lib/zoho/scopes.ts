export const ZOHO_SCOPES = [
  "ZohoProjects.portals.READ",
  "ZohoProjects.projects.READ",
  "ZohoProjects.tasks.ALL",
] as const;

export type ZohoScope = (typeof ZOHO_SCOPES)[number];
