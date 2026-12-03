import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { assertSameOrigin, auditEvent, createPasswordSetupToken, disableUserMfa, getCurrentUser, hashPassword, mfaRequiredResponse, passwordChangeRequired, withTransaction } from "@/lib/auth";
import { getDatabase } from "@/lib/db/sqlite";
import { maskContactEmail, maskContactPhone, maskSurname } from "@/lib/audit-privacy";
import { verifyRecentMfa } from "@/lib/admin/recent-mfa";
import { formatoFechaHora } from "@/lib/fechas";
import { ROLE_LABEL, type Role } from "@/data/mock";
import { readJson, RequestInputError } from "@/lib/http";
import { publicUrl } from "@/lib/public-url";
import { enqueueZohoCrmOutbox, enqueueZohoOutbox, enqueueZohoUserOutbox, hasCurrentClientConsent } from "@/lib/zoho/outbox";
import { scheduleZohoDelivery } from "@/lib/zoho/adapter";
import { canEnableZohoCrmSync, canEnableZohoManagerSync, getZohoTransport, isZohoCrmSyncEnabled, isZohoManagerSyncEnabled } from "@/lib/integrations/settings";

const VALID_ROLES = ["cliente", "gestor_tramites_cfe", "coordinador_idc", "admin_seguridad"];
const VALID_STATUSES = ["pendiente", "activo", "bloqueado", "baja"];
const ZOHO_SYNC_ERRORS = new Set([
  "Faltan permisos: reconecta Zoho",
  "Límite de usuarios del plan alcanzado",
  "Zoho limitó las peticiones; reintenta más tarde.",
  "Zoho rechazó la conexión; reconecta Zoho.",
  "La sincronización de Gestores está desactivada.",
  "No se pudo sincronizar el Gestor con Zoho Projects.",
]);

function safeZohoSyncError(value: string | null): string | null {
  if (!value) return null;
  return ZOHO_SYNC_ERRORS.has(value) ? value : "No se pudo sincronizar el Gestor con Zoho Projects.";
}

function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  const passwordResponse = passwordChangeRequired(user);
  if (passwordResponse) return passwordResponse;
  if (!user || user.role !== "admin_seguridad") return NextResponse.json({ error: "No autorizado." }, { status: 403 });
  const mfaResponse = mfaRequiredResponse(user);
  if (mfaResponse) return mfaResponse;
  const zohoSyncEnabled = isZohoManagerSyncEnabled();
  const crmSyncEnabled = isZohoCrmSyncEnabled();
  const users = getDatabase().prepare(
    `SELECT u.id, u.email, u.display_name, u.apellidos, u.telefono_contacto, u.role, u.status, u.created_at, u.last_login_at,
            u.must_change_password,
            CASE WHEN u.role = 'coordinador_idc' THEN (
              SELECT COUNT(*) FROM expediente_assignments ea
              JOIN expedientes e ON e.id = ea.expediente_id
              WHERE ea.user_id = u.id AND ea.assignment_type = 'coordinador_idc' AND ea.ends_at IS NULL
                AND e.status IN ('borrador', 'activo', 'observado')
            ) ELSE 0             END AS responsible_count,
            CASE WHEN u.id = ? THEN 1 ELSE 0 END AS is_self,
            EXISTS (SELECT 1 FROM user_mfa m WHERE m.user_id = u.id AND m.enabled_at IS NOT NULL) AS mfa_enabled,
            CASE WHEN u.role != 'coordinador_idc' OR u.status != 'activo' OR ? = 0 THEN 'no_aplica'
              ELSE COALESCE(z.status, 'pendiente') END AS zoho_sync_status,
            CASE WHEN ? = 1 AND u.role = 'coordinador_idc' AND u.status = 'activo' AND z.status = 'error'
              THEN z.last_error ELSE NULL END AS zoho_sync_last_error,
            CASE WHEN u.role = 'cliente' THEN COALESCE(c.status, 'no_aplica') ELSE 'no_aplica' END AS crm_sync_status,
            CASE WHEN u.role = 'cliente' AND c.status = 'error' THEN c.last_error ELSE NULL END AS crm_sync_last_error,
            CASE WHEN u.role = 'cliente' THEN c.synced_at ELSE NULL END AS crm_synced_at
     FROM users u LEFT JOIN zoho_user_sync z ON z.user_id = u.id
       LEFT JOIN zoho_crm_contact_sync c ON c.user_id = u.id ORDER BY u.created_at`,
  ).all(user.id, zohoSyncEnabled ? 1 : 0, zohoSyncEnabled ? 1 : 0) as Array<{
    id: string; email: string; display_name: string; apellidos: string | null; telefono_contacto: string | null;
    role: string; status: string; created_at: string; last_login_at: string | null; must_change_password: number;
    responsible_count: number; is_self: number; mfa_enabled: number; zoho_sync_status: string; zoho_sync_last_error: string | null;
    crm_sync_status: string; crm_sync_last_error: string | null; crm_synced_at: string | null;
  }>;
  const requiredRoles = ["admin_seguridad", ...(process.env.MFA_REQUIRED_ROLES ?? "")
    .split(",")
    .map((role) => role.trim())
    .filter((role) => ["cliente", "coordinador_idc", "gestor_tramites_cfe"].includes(role))];
  const placeholders = requiredRoles.map(() => "?").join(", ");
  const params = new URL(request.url).searchParams;
  if (params.get("format") === "csv") {
    const role = params.get("role")?.trim() ?? "";
    const status = params.get("status")?.trim() ?? "";
    const pendingMfa = params.get("mfaPending") ?? "";
    if ((role && !VALID_ROLES.includes(role)) || (status && !VALID_STATUSES.includes(status)) ||
      (pendingMfa && pendingMfa !== "1" && pendingMfa !== "0")) {
      return NextResponse.json({ error: "Los filtros de exportación no son válidos." }, { status: 400 });
    }
    const conditions = ["1 = 1"];
    const values: string[] = [];
    if (role) { conditions.push("role = ?"); values.push(role); }
    if (status) { conditions.push("status = ?"); values.push(status); }
    const mfaPendingCondition = `role IN (${placeholders}) AND NOT EXISTS (
      SELECT 1 FROM user_mfa m WHERE m.user_id = users.id AND m.enabled_at IS NOT NULL
    )`;
    if (pendingMfa === "1") conditions.push(mfaPendingCondition);
    if (pendingMfa === "0") conditions.push(`NOT (${mfaPendingCondition})`);
    const filterValues = [...values, ...(pendingMfa ? requiredRoles : [])];
    const rows = getDatabase().prepare(`
      SELECT display_name, role, status, last_login_at,
        CASE WHEN EXISTS (
          SELECT 1 FROM user_mfa m WHERE m.user_id = users.id AND m.enabled_at IS NOT NULL
        ) THEN 'Sí' ELSE 'No' END AS mfa
      FROM users
      WHERE ${conditions.join(" AND ")}
      ORDER BY created_at, id
    `).all(...filterValues) as Array<{
      display_name: string; role: Role; status: string; last_login_at: string | null; mfa: string;
    }>;
    const lines = [
      ["nombre", "rol", "estado", "mfa", "ultimo_acceso"].map(csvCell).join(","),
      ...rows.map((row) => [
        row.display_name,
        ROLE_LABEL[row.role],
        row.status,
        row.mfa,
        row.last_login_at ? formatoFechaHora(row.last_login_at) : "",
      ].map(csvCell).join(",")),
    ];
    return new Response(lines.join("\r\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="cuentas.csv"',
        "x-content-type-options": "nosniff",
      },
    });
  }
  const summary = getDatabase().prepare(`
    SELECT
      SUM(CASE WHEN status = 'activo' THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN status = 'bloqueado' THEN 1 ELSE 0 END) AS blocked,
      SUM(CASE WHEN status = 'pendiente' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN status = 'baja' THEN 1 ELSE 0 END) AS deactivated,
      SUM(CASE WHEN role IN (${placeholders}) AND NOT EXISTS (
        SELECT 1 FROM user_mfa m WHERE m.user_id = users.id AND m.enabled_at IS NOT NULL
      ) THEN 1 ELSE 0 END) AS mfa_pending
    FROM users
  `).get(...requiredRoles) as {
    active: number | null; blocked: number | null; pending: number | null; deactivated: number | null; mfa_pending: number | null;
  };
  return NextResponse.json({
    users: users.map((account) => ({
      ...account,
      email: maskContactEmail(account.email) ?? "Correo no disponible",
      apellidos: maskSurname(account.apellidos),
      telefono_contacto: maskContactPhone(account.telefono_contacto),
      is_self: account.is_self === 1,
      mfa_required: requiredRoles.includes(account.role),
      zoho_sync_status: ["sincronizado", "pendiente", "error", "no_aplica"].includes(account.zoho_sync_status)
        ? account.zoho_sync_status
        : "error",
      zoho_sync_last_error: safeZohoSyncError(account.zoho_sync_last_error),
      crm_sync_status: ["sincronizado", "pendiente", "error", "no_aplica"].includes(account.crm_sync_status)
        ? account.crm_sync_status : "error",
      crm_sync_last_error: account.crm_sync_last_error && [
        "Faltan permisos: reconecta Zoho",
        "Zoho limitó las peticiones; reintenta más tarde.",
        "Zoho rechazó la conexión; reconecta Zoho.",
        "La sincronización de clientes está desactivada.",
        "No se pudo sincronizar el cliente con Zoho CRM.",
      ].includes(account.crm_sync_last_error) ? account.crm_sync_last_error : account.crm_sync_last_error ? "No se pudo sincronizar el cliente con Zoho CRM." : null,
    })),
    zohoSyncEnabled,
    crmSyncEnabled,
    summary: {
      active: Number(summary.active ?? 0),
      blocked: Number(summary.blocked ?? 0),
      pending: Number(summary.pending ?? 0),
      deactivated: Number(summary.deactivated ?? 0),
      mfaPending: Number(summary.mfa_pending ?? 0),
    },
  });
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const actor = await getCurrentUser();
    const passwordResponse = passwordChangeRequired(actor);
    if (passwordResponse) return passwordResponse;
    if (!actor || actor.role !== "admin_seguridad") return NextResponse.json({ error: "No autorizado." }, { status: 403 });
    const mfaResponse = mfaRequiredResponse(actor);
    if (mfaResponse) return mfaResponse;
    const body = await readJson<{
      userId?: string;
      action?: "block" | "unblock" | "revoke" | "create_gestor" | "create_account" | "update_profile" | "reset_password" | "reset_client_password" | "disable_mfa" | "deactivate" | "reactivate" | "sync_zoho" | "sync_crm";
      role?: string;
      email?: string;
      displayName?: string;
      apellidos?: string | null;
      telefonoContacto?: string | null;
      code?: string;
      reason?: string;
      reassignToId?: string;
    }>(request);
    const database = getDatabase();
    const outboxIds: string[] = [];
    if ((body.role !== undefined && body.action !== "create_account") ||
      (body.email !== undefined && body.action !== "create_account" && body.action !== "create_gestor")) {
      return NextResponse.json({ error: "El rol y el correo no se pueden cambiar desde esta acción." }, { status: 400 });
    }
    if (body.action === "create_account") {
      const role = body.role;
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const displayName = typeof body.displayName === "string" ? body.displayName.trim() : "";
      const apellidos = typeof body.apellidos === "string" ? body.apellidos.trim() || null : null;
      const telefonoContacto = typeof body.telefonoContacto === "string" ? body.telefonoContacto.trim() || null : null;
      if ((role !== "cliente" && role !== "admin_seguridad") || !email || !displayName ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || displayName.length > 100 ||
        (body.apellidos !== undefined && body.apellidos !== null && typeof body.apellidos !== "string") ||
        (body.telefonoContacto !== undefined && body.telefonoContacto !== null && typeof body.telefonoContacto !== "string") ||
        (apellidos && apellidos.length > 120) || (telefonoContacto && (telefonoContacto.length > 40 || !/^[+()\d .-]+$/.test(telefonoContacto)))) {
        return NextResponse.json({ error: "Rol, nombre y correo válido son requeridos; revisa también los límites de los datos opcionales." }, { status: 400 });
      }
      if (role === "admin_seguridad") {
        const mfa = verifyRecentMfa(actor.id, actor.sessionId, body.code);
        if (mfa === "required") return NextResponse.json({ error: "Ingresa un código OneAuth reciente para crear un administrador.", mfaRequired: true }, { status: 428 });
        if (mfa === "invalid") return NextResponse.json({ error: "El código OneAuth no es válido." }, { status: 401 });
      }
      if (database.prepare("SELECT id FROM users WHERE email = ?").get(email)) {
        return NextResponse.json({ error: "No fue posible crear la cuenta con ese correo." }, { status: 409 });
      }
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      let setup: { token: string; expiresAt: string } | undefined;
      try {
        withTransaction(() => {
          if (role === "admin_seguridad") {
            const activeAdmins = Number((database.prepare(
              "SELECT COUNT(*) AS count FROM users WHERE role = 'admin_seguridad' AND status = 'activo'",
            ).get() as { count: number }).count);
            if (activeAdmins >= 3) throw new Error("ACTIVE_ADMIN_LIMIT");
          }
          database.prepare(`INSERT INTO users
            (id, email, display_name, apellidos, telefono_contacto, role, status, password_hash, must_change_password, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'activo', ?, 1, ?, ?)`)
            .run(id, email, displayName, apellidos, telefonoContacto, role, hashPassword(crypto.randomBytes(32).toString("base64url")), now, now);
          auditEvent({
            actorId: actor.id,
            actorRole: actor.role,
            eventType: role === "cliente" ? "alta_cliente_admin" : "alta_admin_respaldo",
            entityType: "user",
            entityId: id,
          });
          setup = createPasswordSetupToken(id, actor.id);
        });
      } catch (error) {
        if (error instanceof Error && error.message === "ACTIVE_ADMIN_LIMIT") {
          return NextResponse.json({ error: "No se pueden crear más de 3 administradores activos." }, { status: 409 });
        }
        if (error instanceof Error && error.message.includes("UNIQUE constraint failed: users.email")) {
          return NextResponse.json({ error: "No fue posible crear la cuenta con ese correo." }, { status: 409 });
        }
        throw error;
      }
      if (!setup) throw new Error("No se pudo generar el enlace de definición de contraseña.");
      return NextResponse.json({
        user: { id, email: maskContactEmail(email), display_name: displayName, role, status: "activo" },
        setupUrl: publicUrl(`/definir-contrasena?token=${encodeURIComponent(setup.token)}`, request).toString(),
        expiresAt: setup.expiresAt,
      }, { status: 201 });
    }
    if (body.action === "create_gestor") {
      const email = body.email?.trim().toLowerCase();
      const displayName = body.displayName?.trim();
      const apellidos = body.apellidos?.trim() || null;
      if (!email || !displayName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json({ error: "Nombre y correo válido son requeridos." }, { status: 400 });
      }
      if (database.prepare("SELECT id FROM users WHERE email = ?").get(email)) return NextResponse.json({ error: "No fue posible crear el Gestor IDC." }, { status: 409 });
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      withTransaction(() => {
        database.prepare("INSERT INTO users (id, email, display_name, apellidos, role, status, password_hash, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 'coordinador_idc', 'activo', ?, 1, ?, ?)").run(id, email, displayName, apellidos, hashPassword(crypto.randomBytes(32).toString("base64url")), now, now);
        auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "alta_gestor_idc", entityType: "user", entityId: id });
        const outboxId = enqueueZohoUserOutbox(id, "usuario_zoho_alta", now);
        if (outboxId) outboxIds.push(outboxId);
      });
      for (const outboxId of outboxIds) scheduleZohoDelivery(outboxId);
      const setup = createPasswordSetupToken(id, actor.id);
      return NextResponse.json({ user: { id, email: maskContactEmail(email), display_name: displayName, role: "coordinador_idc", status: "activo" }, setupUrl: publicUrl(`/definir-contrasena?token=${encodeURIComponent(setup.token)}`, request).toString(), expiresAt: setup.expiresAt }, { status: 201 });
    }
    if (!body.userId || !body.action) return NextResponse.json({ error: "Faltan datos." }, { status: 400 });
    if (!["block", "unblock", "revoke", "update_profile", "reset_password", "reset_client_password", "disable_mfa", "deactivate", "reactivate", "sync_zoho", "sync_crm"].includes(body.action)) {
      return NextResponse.json({ error: "La acción de cuenta no es válida." }, { status: 400 });
    }
    const statusAction = body.action === "deactivate" || body.action === "reactivate";
    const unrestrictedTargetAction = statusAction || body.action === "update_profile";
    const target = unrestrictedTargetAction
      ? database.prepare("SELECT id, role, status FROM users WHERE id = ?").get(body.userId) as { id: string; role: string; status: string } | undefined
      : database.prepare("SELECT id, role, status FROM users WHERE id = ? AND role != 'admin_seguridad'").get(body.userId) as { id: string; role: string; status: string } | undefined;
    if (!target) return NextResponse.json({ error: "Usuario no disponible." }, { status: 404 });
    if (body.action === "sync_crm") {
      if (target.role !== "cliente" || target.status !== "activo" || !hasCurrentClientConsent(target.id)) {
        return NextResponse.json({ error: "Solo se sincronizan clientes activos que aceptaron el aviso vigente." }, { status: 409 });
      }
      if (!isZohoCrmSyncEnabled() || getZohoTransport() !== "api") {
        return NextResponse.json({ error: "Activa la sincronización de clientes en Integraciones." }, { status: 409 });
      }
      if (!canEnableZohoCrmSync()) return NextResponse.json({ error: "Faltan permisos: reconecta Zoho" }, { status: 409 });
      let outboxId: string | null = null;
      withTransaction(() => {
        outboxId = enqueueZohoCrmOutbox(target.id, "contacto_crm_actualizacion");
        if (outboxId) auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "sincronizacion_cliente_crm_solicitada", entityType: "user", entityId: target.id });
      });
      if (!outboxId) return NextResponse.json({ error: "No fue posible encolar la sincronización de clientes." }, { status: 409 });
      scheduleZohoDelivery(outboxId);
      return NextResponse.json({ ok: true, status: "pendiente" });
    }
    if (body.action === "sync_zoho") {
      if (target.role !== "coordinador_idc" || target.status !== "activo") {
        return NextResponse.json({ error: "Solo se sincronizan Gestores IDC activos." }, { status: 409 });
      }
      if (!isZohoManagerSyncEnabled() || getZohoTransport() !== "api") {
        return NextResponse.json({ error: "Activa la sincronización de Gestores en Integraciones." }, { status: 409 });
      }
      if (!canEnableZohoManagerSync()) {
        return NextResponse.json({ error: "Faltan permisos: reconecta Zoho" }, { status: 409 });
      }
      let outboxId: string | null = null;
      withTransaction(() => {
        outboxId = enqueueZohoUserOutbox(target.id, "usuario_zoho_alta");
        if (outboxId) {
          auditEvent({
            actorId: actor.id,
            actorRole: actor.role,
            eventType: "sincronizacion_gestor_zoho_solicitada",
            entityType: "user",
            entityId: target.id,
          });
        }
      });
      if (!outboxId) return NextResponse.json({ error: "La sincronización de Gestores está desactivada." }, { status: 409 });
      scheduleZohoDelivery(outboxId);
      return NextResponse.json({ ok: true, status: "pendiente" });
    }
    if (body.action === "update_profile") {
      const mfa = verifyRecentMfa(actor.id, actor.sessionId, body.code);
      if (mfa === "required") return NextResponse.json({ error: "Ingresa un código OneAuth reciente para editar los datos.", mfaRequired: true }, { status: 428 });
      if (mfa === "invalid") return NextResponse.json({ error: "El código OneAuth no es válido." }, { status: 401 });
      const displayName = typeof body.displayName === "string" ? body.displayName.trim() : undefined;
      const apellidos = body.apellidos === undefined
        ? undefined
        : body.apellidos === null ? null : typeof body.apellidos === "string" ? body.apellidos.trim() || null : undefined;
      const telefonoContacto = body.telefonoContacto === undefined
        ? undefined
        : body.telefonoContacto === null ? null : typeof body.telefonoContacto === "string" ? body.telefonoContacto.trim() || null : undefined;
      if ((body.displayName !== undefined && (typeof body.displayName !== "string" || !displayName || displayName.length > 100)) ||
        (body.apellidos !== undefined && body.apellidos !== null && typeof body.apellidos !== "string") ||
        (body.telefonoContacto !== undefined && body.telefonoContacto !== null && typeof body.telefonoContacto !== "string") ||
        (body.apellidos !== undefined && typeof apellidos === "string" && apellidos.length > 120) ||
        (body.telefonoContacto !== undefined && typeof telefonoContacto === "string" &&
          (telefonoContacto.length > 40 || !/^[+()\d .-]+$/.test(telefonoContacto)))) {
        return NextResponse.json({ error: "Revisa los datos y sus límites de longitud." }, { status: 400 });
      }
      const current = database.prepare(
        "SELECT display_name, apellidos, telefono_contacto FROM users WHERE id = ?",
      ).get(target.id) as { display_name: string; apellidos: string | null; telefono_contacto: string | null };
      const updates: Array<[string, string | null]> = [];
      if (displayName !== undefined && displayName !== current.display_name) updates.push(["display_name", displayName]);
      if (apellidos !== undefined && apellidos !== current.apellidos) updates.push(["apellidos", apellidos]);
      if (telefonoContacto !== undefined && telefonoContacto !== current.telefono_contacto) updates.push(["telefono_contacto", telefonoContacto]);
      if (!updates.length) return NextResponse.json({ error: "No hay cambios para guardar." }, { status: 400 });
      withTransaction(() => {
        for (const [field, value] of updates) {
          database.prepare(`UPDATE users SET ${field} = ?, updated_at = ? WHERE id = ?`).run(value, new Date().toISOString(), target.id);
        }
        auditEvent({
          actorId: actor.id,
          actorRole: actor.role,
          eventType: "dato_cuenta_actualizado",
          entityType: "user",
          entityId: target.id,
          metadata: { fields: updates.map(([field]) => field) },
        });
        if (target.role === "cliente") {
          const outboxId = enqueueZohoCrmOutbox(target.id, "contacto_crm_actualizacion");
          if (outboxId) outboxIds.push(outboxId);
        }
      });
      for (const outboxId of outboxIds) scheduleZohoDelivery(outboxId);
      return NextResponse.json({ ok: true });
    }
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (body.action === "disable_mfa" && [...reason].length < 5) {
      return NextResponse.json({ error: "El motivo debe tener al menos 5 caracteres." }, { status: 400 });
    }
    if (body.action === "deactivate" && [...reason].length < 5) {
      return NextResponse.json({ error: "El motivo debe tener al menos 5 caracteres." }, { status: 400 });
    }
    if (body.action === "deactivate" && target.id === actor.id) {
      return NextResponse.json({ error: "No puedes dar de baja tu propia cuenta." }, { status: 409 });
    }
    if (body.action === "deactivate" && target.role === "admin_seguridad" && target.status === "activo") {
      const activeAdmins = Number((database.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin_seguridad' AND status = 'activo'").get() as { count: number }).count);
      if (activeAdmins <= 1) return NextResponse.json({ error: "No se puede dar de baja al último administrador activo." }, { status: 409 });
    }
    if (body.action === "reactivate" && target.status !== "baja") {
      return NextResponse.json({ error: "La cuenta no está dada de baja." }, { status: 409 });
    }
    if (body.action === "reactivate" && target.role === "admin_seguridad") {
      const mfa = verifyRecentMfa(actor.id, actor.sessionId, body.code);
      if (mfa === "required") return NextResponse.json({ error: "Ingresa un código OneAuth reciente para reactivar un administrador.", mfaRequired: true }, { status: 428 });
      if (mfa === "invalid") return NextResponse.json({ error: "El código OneAuth no es válido." }, { status: 401 });
    }
    if (body.action === "deactivate" && target.status === "baja") {
      return NextResponse.json({ error: "La cuenta ya está dada de baja." }, { status: 409 });
    }
    if (body.action === "deactivate" && target.role === "coordinador_idc") {
      const activeCount = Number((database.prepare(`
        SELECT COUNT(*) AS count FROM expediente_assignments ea
        JOIN expedientes e ON e.id = ea.expediente_id
        WHERE ea.user_id = ? AND ea.assignment_type = 'coordinador_idc'
          AND ea.ends_at IS NULL AND e.status IN ('borrador', 'activo', 'observado')
      `).get(target.id) as { count: number }).count);
      if (activeCount > 0) {
        const newManager = body.reassignToId
          ? database.prepare("SELECT id FROM users WHERE id = ? AND role = 'coordinador_idc' AND status = 'activo' AND id != ?").get(body.reassignToId, target.id)
          : undefined;
        if (!newManager) return NextResponse.json({ error: "Reasigna los expedientes activos a otro Gestor IDC antes de dar de baja esta cuenta.", activeExpedientes: activeCount }, { status: 409 });
      }
    }
    let returnValue: { ok: boolean; setupUrl?: string; expiresAt?: string; unassignedCount?: number } | undefined;
    withTransaction(() => {
      const now = new Date().toISOString();
      if (body.action === "deactivate") {
        if (target.role === "coordinador_idc") {
          const affected = database.prepare(`
            SELECT e.id, e.folio FROM expediente_assignments ea
            JOIN expedientes e ON e.id = ea.expediente_id
            WHERE ea.user_id = ? AND ea.assignment_type = 'coordinador_idc'
              AND ea.ends_at IS NULL AND e.status IN ('borrador', 'activo', 'observado')
          `).all(target.id) as Array<{ id: string; folio: string }>;
          if (affected.length && !body.reassignToId) throw new Error("ACTIVE_ASSIGNMENTS_REQUIRE_REASSIGNMENT");
          if (affected.length) {
            const newManager = database.prepare("SELECT id FROM users WHERE id = ? AND role = 'coordinador_idc' AND status = 'activo' AND id != ?").get(body.reassignToId, target.id) as { id: string } | undefined;
            if (!newManager) throw new Error("RESPONSABLE_NOT_FOUND");
            for (const expediente of affected) {
              database.prepare("UPDATE expediente_assignments SET ends_at = ? WHERE expediente_id = ? AND assignment_type = 'coordinador_idc' AND ends_at IS NULL").run(now, expediente.id);
              database.prepare("INSERT INTO expediente_assignments (id, expediente_id, user_id, assignment_type, assigned_by, starts_at, created_at) VALUES (?, ?, ?, 'coordinador_idc', ?, ?, ?)").run(crypto.randomUUID(), expediente.id, newManager.id, actor.id, now, now);
              database.prepare("UPDATE expedientes SET gestor_id = ?, updated_at = ? WHERE id = ?").run(newManager.id, now, expediente.id);
              database.prepare("INSERT INTO notifications (id, user_id, expediente_id, type, priority, title, body, created_at) VALUES (?, ?, ?, 'expediente_asignado', 'normal', 'Nuevo responsable IDC', ?, ?)").run(crypto.randomUUID(), newManager.id, expediente.id, `Se te reasignó el expediente ${expediente.folio}.`, now);
              outboxIds.push(enqueueZohoOutbox(expediente.id, "reasignacion_responsable", now));
              auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "reasignacion_responsable_idc", entityType: "expediente_assignment", entityId: expediente.id, expedienteId: expediente.id, metadata: { responsable_anterior_id: target.id, responsable_nuevo_id: newManager.id } });
            }
          }
        }
        database.prepare("UPDATE users SET status = 'baja', updated_at = ? WHERE id = ?").run(now, target.id);
        if (target.role === "coordinador_idc") {
          const outboxId = enqueueZohoUserOutbox(target.id, "usuario_zoho_baja", now);
          if (outboxId) outboxIds.push(outboxId);
        }
        if (target.role === "cliente") {
          const outboxId = enqueueZohoCrmOutbox(target.id, "contacto_crm_baja", now);
          if (outboxId) outboxIds.push(outboxId);
        }
        database.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").run(now, target.id);
        database.prepare("UPDATE password_recovery_codes SET status = 'reemplazado' WHERE user_id = ? AND status = 'activo'").run(target.id);
        database.prepare("UPDATE password_recovery_requests SET status = 'atendida', handled_by = ?, handled_at = ? WHERE lower(email) = lower((SELECT email FROM users WHERE id = ?)) AND status = 'pendiente'").run(actor.id, now, target.id);
        auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "baja_cuenta", entityType: "user", entityId: target.id, metadata: { reason } });
        returnValue = { ok: true };
      } else if (body.action === "reactivate") {
        if (target.role === "admin_seguridad") {
          const activeAdmins = Number((database.prepare(
            "SELECT COUNT(*) AS count FROM users WHERE role = 'admin_seguridad' AND status = 'activo'",
          ).get() as { count: number }).count);
          if (activeAdmins >= 3) throw new Error("ACTIVE_ADMIN_LIMIT_REACTIVATION");
        }
        database.prepare("UPDATE users SET status = 'activo', updated_at = ? WHERE id = ?").run(now, target.id);
        if (target.role === "coordinador_idc") {
          const outboxId = enqueueZohoUserOutbox(target.id, "usuario_zoho_alta", now);
          if (outboxId) outboxIds.push(outboxId);
        }
        if (target.role === "cliente") {
          const outboxId = enqueueZohoCrmOutbox(target.id, "contacto_crm_alta", now);
          if (outboxId) outboxIds.push(outboxId);
        }
        auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "reactivacion_cuenta", entityType: "user", entityId: target.id });
        returnValue = { ok: true };
      } else if (body.action === "block") {
        database.prepare("UPDATE users SET status = 'bloqueado', updated_at = ? WHERE id = ?").run(now, target.id);
        if (target.role === "coordinador_idc") {
          const affected = database.prepare(`
            SELECT e.id, e.folio FROM expedientes e
            JOIN expediente_assignments ea ON ea.expediente_id = e.id
            WHERE ea.user_id = ? AND ea.assignment_type = 'coordinador_idc' AND ea.ends_at IS NULL
          `).all(target.id) as Array<{ id: string; folio: string }>;
          for (const expediente of affected) outboxIds.push(enqueueZohoOutbox(expediente.id, "responsable_bloqueado", now));
          const activeManagers = database.prepare("SELECT id FROM users WHERE role = 'coordinador_idc' AND status = 'activo' AND id != ?").all(target.id) as Array<{ id: string }>;
          for (const manager of activeManagers) {
            database.prepare("INSERT INTO notifications (id, user_id, type, priority, title, body, created_at) VALUES (?, ?, 'responsable_bloqueado', 'alta', 'Reasignación necesaria', ?, ?)").run(crypto.randomUUID(), manager.id, `El Gestor IDC bloqueado dejó ${affected.length} expediente(s) sin responsable activo. Revisa y reasigna.`, now);
          }
          auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "bloqueo", entityType: "user", entityId: target.id, metadata: { expedientes_sin_responsable_activo: affected.length } });
          returnValue = { ok: true, unassignedCount: affected.length };
        }
        if (target.role !== "coordinador_idc") auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "bloqueo", entityType: "user", entityId: target.id });
      } else if (body.action === "unblock") {
        database.prepare("UPDATE users SET status = 'activo', updated_at = ? WHERE id = ?").run(now, target.id);
        auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "desbloqueo", entityType: "user", entityId: target.id });
      } else if (body.action === "reset_password") {
        if (target.role !== "coordinador_idc") throw new Error("USER_NOT_MANAGER");
        database.prepare("UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?").run(hashPassword(crypto.randomBytes(32).toString("base64url")), now, target.id);
        database.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").run(now, target.id);
        auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "reset_contrasena", entityType: "user", entityId: target.id });
        const setup = createPasswordSetupToken(target.id, actor.id);
        returnValue = { ok: true, setupUrl: publicUrl(`/definir-contrasena?token=${encodeURIComponent(setup.token)}`, request).toString(), expiresAt: setup.expiresAt };
      } else if (body.action === "reset_client_password") {
        if (target.role !== "cliente") throw new Error("USER_NOT_CLIENT");
        database.prepare("UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?").run(hashPassword(crypto.randomBytes(32).toString("base64url")), now, target.id);
        database.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").run(now, target.id);
        auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "recuperacion_cliente_generada", entityType: "user", entityId: target.id });
        const setup = createPasswordSetupToken(target.id, actor.id);
        returnValue = { ok: true, setupUrl: publicUrl(`/definir-contrasena?token=${encodeURIComponent(setup.token)}`, request).toString(), expiresAt: setup.expiresAt };
      } else if (body.action === "disable_mfa") {
        disableUserMfa(target.id);
        database.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").run(now, target.id);
        auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "mfa_desvinculado_admin", entityType: "user_mfa", entityId: target.id, metadata: { reason } });
        returnValue = { ok: true };
      } else {
        database.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").run(now, target.id);
        auditEvent({ actorId: actor.id, actorRole: actor.role, eventType: "revocacion_sesiones", entityType: "user", entityId: target.id });
      }
    });
    for (const id of outboxIds) scheduleZohoDelivery(id);
    return NextResponse.json(returnValue ?? { ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof RequestInputError) return NextResponse.json({ error: error.message }, { status: error.status });
    if (error instanceof Error && error.message === "ACTIVE_ADMIN_LIMIT_REACTIVATION") {
      return NextResponse.json({ error: "No se pueden tener más de 3 administradores activos." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "ACTIVE_ASSIGNMENTS_REQUIRE_REASSIGNMENT") {
      return NextResponse.json({ error: "Reasigna los expedientes activos a otro Gestor IDC antes de dar de baja esta cuenta." }, { status: 409 });
    }
    if (error instanceof Error && error.message === "RESPONSABLE_NOT_FOUND") {
      return NextResponse.json({ error: "El Gestor IDC de destino no existe o no está activo." }, { status: 400 });
    }
    return NextResponse.json({ error: "No fue posible actualizar la cuenta." }, { status: 500 });
  }
}
