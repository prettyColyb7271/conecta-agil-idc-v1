import "server-only";

import { ROLE_LABEL, type Role } from "@/data/mock";
import { getDatabase } from "@/lib/db/sqlite";
import { AVISO_VERSION } from "@/lib/privacidad";
import { getZohoTransport } from "@/lib/integrations/settings";
import { getIncidentsDashboard } from "@/lib/admin/incidents";
import { inicioDiaHermosillo } from "@/lib/fechas";

type EstadoCuenta = "activo" | "bloqueado" | "pendiente" | "baja";
type DiaActividad = { fecha: string; correctos: number; fallidos: number; enviados: number; enviosFallidos: number };

export type AdminDashboardData = {
  example: boolean;
  roles: Array<{ role: Role; label: string; count: number }>;
  statuses: Array<{ status: "activo" | "bloqueado" | "pendiente"; label: string; count: number }>;
  pendingPasswords: number;
  pendingRegistrations: number;
  pendingRecoveries: number;
  mfa: {
    enabled: number;
    requiredTotal: number;
    requiredEnabled: number;
    requiredRoles: Array<{ role: Role; label: string }>;
    missingRequired: Array<{ role: string; count: number }>;
  };
  activity: {
    loginsOk: number;
    loginsFailed: number;
    blocks: number;
    mfaFailed: number;
    mfaDecryptFailed: number;
    passwordLinks: number;
  };
  integrations: { pending: number; sent: number; failed: number; transport: "file" | "api" };
  privacyNotice: { version: string; currentAccepted: number; previousAccepted: number };
  alerts: { blockedResponsibles: number; failedOutbox: number; backupStale: boolean; integrityErrors: number; alerts24h: number };
  roleStatuses: Array<{ label: string; counts: Record<EstadoCuenta, number> }>;
  daily: DiaActividad[];
  mensajes: { total14Dias: number; sinResponderMas24h: number };
};

const ROLES = Object.keys(ROLE_LABEL) as Role[];
const DASHBOARD_ROLES = ROLES.filter((role) => role !== "gestor_tramites_cfe");
const STATUS_LABELS = {
  activo: "Activas",
  bloqueado: "Bloqueadas",
  pendiente: "Pendientes",
} as const;

function dateHermosillo(value: Date | string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Hermosillo", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function ultimoPeriodo(now: Date): DiaActividad[] {
  const today = dateHermosillo(now);
  const date = new Date(`${today}T00:00:00.000Z`);
  return Array.from({ length: 14 }, (_, index) => {
    const day = new Date(date);
    day.setUTCDate(day.getUTCDate() - 13 + index);
    return { fecha: day.toISOString().slice(0, 10), correctos: 0, fallidos: 0, enviados: 0, enviosFallidos: 0 };
  });
}

function requiredRoles(): Role[] {
  const configured = (process.env.MFA_REQUIRED_ROLES ?? "")
    .split(",")
    .map((role) => role.trim())
    .filter((role): role is Role => ROLES.includes(role as Role));
  return [...new Set<Role>(["admin_seguridad", ...configured])];
}

export function getMensajesDashboardMetrics(): AdminDashboardData["mensajes"] {
  const database = getDatabase();
  const total = database.prepare(`
    SELECT COUNT(*) AS total FROM expediente_mensajes
    WHERE created_at >= ?
  `).get(new Date(Date.now() - 14 * 86400000).toISOString()) as { total: number };
  const pendientes = database.prepare(`
    SELECT COUNT(DISTINCT m.expediente_id) AS total FROM expediente_mensajes m
    WHERE m.autor_rol = 'cliente' AND m.created_at < ?
      AND NOT EXISTS (
        SELECT 1 FROM expediente_mensajes posterior
        WHERE posterior.expediente_id = m.expediente_id AND posterior.created_at > m.created_at
      )
  `).get(new Date(Date.now() - 86400000).toISOString()) as { total: number };
  return { total14Dias: Number(total.total), sinResponderMas24h: Number(pendientes.total) };
}

export function getAdminDashboardData(): AdminDashboardData {
  const database = getDatabase();
  const roleCounts = database.prepare("SELECT role, COUNT(*) AS count FROM users GROUP BY role").all() as Array<{ role: Role; count: number }>;
  const statusCounts = database.prepare("SELECT status, COUNT(*) AS count FROM users GROUP BY status").all() as Array<{ status: "activo" | "bloqueado" | "pendiente"; count: number }>;
  const roleMap = new Map(roleCounts.map((row) => [row.role, Number(row.count)]));
  const statusMap = new Map(statusCounts.map((row) => [row.status, Number(row.count)]));
  const pendingPasswords = Number(database.prepare("SELECT COUNT(*) AS count FROM users WHERE must_change_password = 1").get()?.count ?? 0);
  const pendingRegistrations = Number(database.prepare("SELECT COUNT(*) AS count FROM account_requests WHERE status = 'pendiente'").get()?.count ?? 0);
  const pendingRecoveries = Number(database.prepare("SELECT COUNT(*) AS count FROM password_recovery_requests WHERE status = 'pendiente'").get()?.count ?? 0);
  const mfaEnabled = Number(database.prepare("SELECT COUNT(*) AS count FROM user_mfa WHERE enabled_at IS NOT NULL").get()?.count ?? 0);
  const required = requiredRoles();
  const placeholders = required.map(() => "?").join(", ");
  const missingRequired = database.prepare(`
    SELECT role, COUNT(*) AS count
    FROM users
    WHERE role IN (${placeholders})
      AND NOT EXISTS (
        SELECT 1 FROM user_mfa m
        WHERE m.user_id = users.id AND m.enabled_at IS NOT NULL
      )
    GROUP BY role
  `).all(...required) as Array<{ role: Role; count: number }>;
  const requiredMfa = database.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN EXISTS (SELECT 1 FROM user_mfa m WHERE m.user_id = users.id AND m.enabled_at IS NOT NULL) THEN 1 ELSE 0 END) AS enabled
    FROM users WHERE role IN (${placeholders})
  `).get(...required) as { total: number; enabled: number | null };
  const activity = database.prepare(`
    SELECT
      SUM(CASE WHEN event_type = 'login_ok' THEN 1 ELSE 0 END) AS logins_ok,
      SUM(CASE WHEN event_type = 'login_fallido' THEN 1 ELSE 0 END) AS logins_failed,
      SUM(CASE WHEN event_type IN ('bloqueo', 'login_bloqueado') THEN 1 ELSE 0 END) AS blocks,
      SUM(CASE WHEN event_type = 'mfa_fallido' THEN 1 ELSE 0 END) AS mfa_failed,
      SUM(CASE WHEN event_type = 'mfa_descifrado_fallido' THEN 1 ELSE 0 END) AS mfa_decrypt_failed,
      SUM(CASE WHEN event_type IN ('alta_gestor_idc', 'reset_contrasena', 'recuperacion_cliente_generada') THEN 1 ELSE 0 END) AS password_links
    FROM audit_events
    WHERE julianday(created_at) >= julianday('now', '-24 hours')
  `).get() as {
    logins_ok: number | null;
    logins_failed: number | null;
    blocks: number | null;
    mfa_failed: number | null;
    mfa_decrypt_failed: number | null;
    password_links: number | null;
  };
  const outboxCounts = database.prepare("SELECT status, COUNT(*) AS count FROM outbox GROUP BY status").all() as Array<{ status: string; count: number }>;
  const outbox = new Map(outboxCounts.map((row) => [row.status, Number(row.count)]));
  const blockedResponsibles = database.prepare(`
    SELECT COUNT(DISTINCT ea.expediente_id) AS count
    FROM expediente_assignments ea
    JOIN users u ON u.id = ea.user_id
    WHERE ea.assignment_type = 'coordinador_idc'
      AND ea.ends_at IS NULL
      AND u.status = 'bloqueado'
  `).get() as { count: number };
  const rolesAndStatus = database.prepare("SELECT role, status, COUNT(*) AS count FROM users GROUP BY role, status").all() as Array<{ role: Role; status: EstadoCuenta; count: number }>;
  const roleStatuses = [...DASHBOARD_ROLES.map((role) => ({ role, label: ROLE_LABEL[role] })),
    ...(roleMap.has("gestor_tramites_cfe") ? [{ role: "gestor_tramites_cfe" as Role, label: "Otros roles" }] : []),
  ].map(({ role, label }) => {
    const counts: Record<EstadoCuenta, number> = { activo: 0, bloqueado: 0, pendiente: 0, baja: 0 };
    for (const row of rolesAndStatus) if (row.role === role) counts[row.status] = Number(row.count);
    return { label, counts };
  });
  const daily = ultimoPeriodo(new Date());
  const days = new Map(daily.map((day) => [day.fecha, day]));
  const start = inicioDiaHermosillo(daily[0].fecha);
  const tomorrow = new Date(`${daily.at(-1)!.fecha}T00:00:00.000Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const end = inicioDiaHermosillo(tomorrow.toISOString().slice(0, 10));
  const logins = database.prepare(`
    SELECT event_type, created_at FROM audit_events
    WHERE event_type IN ('login_ok', 'login_fallido')
      AND julianday(created_at) >= julianday(?) AND julianday(created_at) < julianday(?)
  `).all(start, end) as Array<{ event_type: string; created_at: string }>;
  for (const row of logins) {
    const day = days.get(dateHermosillo(row.created_at));
    if (day) day[row.event_type === "login_ok" ? "correctos" : "fallidos"]++;
  }
  const outboxDays = database.prepare(`
    SELECT status, COALESCE(last_attempt_at, created_at) AS fecha FROM outbox
    WHERE status IN ('enviado', 'fallido')
      AND julianday(COALESCE(last_attempt_at, created_at)) >= julianday(?)
      AND julianday(COALESCE(last_attempt_at, created_at)) < julianday(?)
  `).all(start, end) as Array<{ status: "enviado" | "fallido"; fecha: string }>;
  for (const row of outboxDays) {
    const day = days.get(dateHermosillo(row.fecha));
    if (day) day[row.status === "enviado" ? "enviados" : "enviosFallidos"]++;
  }
  const privacyCounts = database.prepare(`
    SELECT
      SUM(CASE WHEN privacy_accepted_version = ? THEN 1 ELSE 0 END) AS current_accepted,
      SUM(CASE WHEN privacy_accepted_version IS NOT NULL AND privacy_accepted_version <> ? THEN 1 ELSE 0 END) AS previous_accepted
    FROM expedientes
  `).get(AVISO_VERSION, AVISO_VERSION) as { current_accepted: number | null; previous_accepted: number | null };
  const latestBackup = database.prepare(`
    SELECT MAX(created_at) AS created_at FROM audit_events
    WHERE event_type = 'almacenamiento_respaldo_creado'
  `).get() as { created_at: string | null };
  const latestIntegrity = database.prepare(`
    SELECT metadata_json FROM audit_events
    WHERE event_type = 'almacenamiento_integridad_revisada'
    ORDER BY created_at DESC LIMIT 1
  `).get() as { metadata_json: string } | undefined;
  const latestBackupTime = latestBackup.created_at ? Date.parse(latestBackup.created_at) : Number.NaN;
  let integrityErrors = 0;
  if (latestIntegrity) {
    const metadata = JSON.parse(latestIntegrity.metadata_json) as { errors?: unknown };
    if (typeof metadata.errors === "number" && Number.isSafeInteger(metadata.errors) && metadata.errors >= 0) {
      integrityErrors = metadata.errors;
    }
  }

  const configuredTransport = getZohoTransport();
  return {
    example: false,
    roles: DASHBOARD_ROLES.map((role) => ({ role, label: ROLE_LABEL[role], count: roleMap.get(role) ?? 0 })),
    statuses: (Object.keys(STATUS_LABELS) as Array<keyof typeof STATUS_LABELS>).map((status) => ({
      status,
      label: STATUS_LABELS[status],
      count: statusMap.get(status) ?? 0,
    })),
    pendingPasswords,
    pendingRegistrations,
    pendingRecoveries,
    mfa: {
      enabled: mfaEnabled,
      requiredTotal: Number(requiredMfa.total),
      requiredEnabled: Number(requiredMfa.enabled ?? 0),
      requiredRoles: required.map((role) => ({ role, label: ROLE_LABEL[role] })),
      missingRequired: missingRequired.map((row) => ({ role: ROLE_LABEL[row.role], count: Number(row.count) })),
    },
    activity: {
      loginsOk: Number(activity.logins_ok ?? 0),
      loginsFailed: Number(activity.logins_failed ?? 0),
      blocks: Number(activity.blocks ?? 0),
      mfaFailed: Number(activity.mfa_failed ?? 0),
      mfaDecryptFailed: Number(activity.mfa_decrypt_failed ?? 0),
      passwordLinks: Number(activity.password_links ?? 0),
    },
    integrations: {
      pending: outbox.get("pendiente") ?? 0,
      sent: outbox.get("enviado") ?? 0,
      failed: outbox.get("fallido") ?? 0,
      transport: configuredTransport,
    },
    privacyNotice: {
      version: AVISO_VERSION,
      currentAccepted: Number(privacyCounts.current_accepted ?? 0),
      previousAccepted: Number(privacyCounts.previous_accepted ?? 0),
    },
    alerts: {
      blockedResponsibles: Number(blockedResponsibles.count),
      failedOutbox: outbox.get("fallido") ?? 0,
      backupStale: !Number.isFinite(latestBackupTime) || Date.now() - latestBackupTime > 24 * 60 * 60 * 1000,
      integrityErrors,
      alerts24h: getIncidentsDashboard().alerts24h,
    },
    roleStatuses,
    daily,
    mensajes: getMensajesDashboardMetrics(),
  };
}

export function getDemoAdminDashboardData(): AdminDashboardData {
  return {
    example: true,
    mensajes: { total14Dias: 12, sinResponderMas24h: 1 },
    roles: [
      { role: "admin_seguridad", label: ROLE_LABEL.admin_seguridad, count: 1 },
      { role: "coordinador_idc", label: ROLE_LABEL.coordinador_idc, count: 2 },
      { role: "cliente", label: ROLE_LABEL.cliente, count: 3 },
    ],
    statuses: [
      { status: "activo", label: STATUS_LABELS.activo, count: 5 },
      { status: "bloqueado", label: STATUS_LABELS.bloqueado, count: 1 },
      { status: "pendiente", label: STATUS_LABELS.pendiente, count: 0 },
    ],
    pendingPasswords: 1,
    pendingRegistrations: 1,
    pendingRecoveries: 0,
    mfa: {
      enabled: 1,
      requiredTotal: 1,
      requiredEnabled: 1,
      requiredRoles: [{ role: "admin_seguridad", label: ROLE_LABEL.admin_seguridad }],
      missingRequired: [],
    },
    activity: { loginsOk: 8, loginsFailed: 1, blocks: 1, mfaFailed: 0, mfaDecryptFailed: 0, passwordLinks: 2 },
    integrations: { pending: 1, sent: 4, failed: 0, transport: "file" },
    privacyNotice: { version: AVISO_VERSION, currentAccepted: 1, previousAccepted: 0 },
    alerts: { blockedResponsibles: 1, failedOutbox: 0, backupStale: false, integrityErrors: 0, alerts24h: 2 },
    roleStatuses: [
      { label: ROLE_LABEL.admin_seguridad, counts: { activo: 1, bloqueado: 0, pendiente: 0, baja: 0 } },
      { label: ROLE_LABEL.coordinador_idc, counts: { activo: 2, bloqueado: 0, pendiente: 0, baja: 0 } },
      { label: ROLE_LABEL.cliente, counts: { activo: 2, bloqueado: 1, pendiente: 0, baja: 0 } },
    ],
    daily: ultimoPeriodo(new Date()).map((day, index) => ({ ...day,
      correctos: index % 4, fallidos: index % 5 === 0 ? 1 : 0,
      enviados: index % 3, enviosFallidos: index === 4 ? 1 : 0,
    })),
  };
}
