export const ZOHO_SCOPES = [
  "ZohoProjects.portals.READ",
  "ZohoProjects.projects.READ",
  "ZohoProjects.tasks.ALL",
] as const;

export const ZOHO_USER_SYNC_SCOPES = [
  "ZohoProjects.users.READ",
  "ZohoProjects.users.CREATE",
  "ZohoProjects.users.DELETE",
] as const;

export const ZOHO_CRM_CONTACT_SCOPES = [
  "ZohoCRM.modules.contacts.ALL",
] as const;

export const ZOHO_ALL_SCOPES = [...ZOHO_SCOPES, ...ZOHO_USER_SYNC_SCOPES, ...ZOHO_CRM_CONTACT_SCOPES] as const;

export type ZohoScope = (typeof ZOHO_ALL_SCOPES)[number];
