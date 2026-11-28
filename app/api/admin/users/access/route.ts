import { NextResponse } from "next/server";
import { assertSameOrigin, auditEvent, getCurrentUser, mfaRequiredResponse, passwordChangeRequired, withTransaction } from "@/lib/auth";
import { getDatabase } from "@/lib/db/sqlite";
import { truncateIp } from "@/lib/audit-privacy";
import { eventLabel } from "@/lib/admin/access-log";
import { readJson, RequestInputError } from "@/lib/http";

type Authorized = {
  user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;
  response: null;
};
type Denied = { user: null; response: NextResponse };

const ACCESS_EVENTS = [
  "login_ok",
  "login_fallido",
  "login_bloqueado",
  "mfa_desafio",
  "mfa_fallido",
  "mfa_vinculacion_iniciada",
  "mfa_vinculado",
  "mfa_desvinculado",
  "mfa_desvinculado_admin",
  "recuperacion_solicitada",
  "recuperacion_limitada",
  "recuperacion_codigo_generado",
  "recuperacion_codigo_usado",
  "recuperacion_codigo_vencido",
  "recuperacion_codigo_agotado",
  "recuperacion_cliente_generada",
  "reset_contrasena",
];

function eventIp(metadataJson: string): string | null {
  try {
    const metadata: unknown = JSON.parse(metadataJson);
    if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
    const ip = (metadata as Record<string, unknown>).ip;
    return typeof ip === "string" ? truncateIp(ip) : null;
  } catch {
    return null;
  }
}

async function authorize(): Promise<Authorized | Denied> {
  const user = await getCurrentUser();
  const passwordResponse = passwordChangeRequired(user);
  if (passwordResponse) return { user: null, response: passwordResponse };
  if (!user || user.role !== "admin_seguridad") {
    return { user: null, response: NextResponse.json({ error: "No autorizado." }, { status: 403 }) };
  }
  const mfaResponse = mfaRequiredResponse(user);
  if (mfaResponse) return { user: null, response: mfaResponse };
  return { user, response: null };
}

export async function GET(request: Request) {
  const access = await authorize();
  if (access.response) return access.response;
  const userId = new URL(request.url).searchParams.get("userId")?.trim();
  if (!userId) return NextResponse.json({ error: "Cuenta requerida." }, { status: 400 });
  const database = getDatabase();
  const target = database.prepare("SELECT id FROM users WHERE id = ?").get(userId);
  if (!target) return NextResponse.json({ error: "La cuenta no existe." }, { status: 404 });
  const now = new Date().toISOString();
  const sessions = database.prepare(`
    SELECT id, created_at, last_seen_at, expires_at
    FROM sessions
    WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
    ORDER BY last_seen_at DESC
  `).all(userId, now) as Array<{ id: string; created_at: string; last_seen_at: string; expires_at: string }>;
  const eventPlaceholders = ACCESS_EVENTS.map(() => "?").join(", ");
  const events = database.prepare(`
    SELECT id, event_type, created_at, metadata_json
    FROM audit_events
    WHERE (actor_id = ? AND event_type IN (${eventPlaceholders}))
       OR (event_type IN ('recuperacion_cliente_generada', 'reset_contrasena')
         AND entity_type = 'user' AND entity_id = ?)
       OR (event_type = 'recuperacion_codigo_generado' AND entity_type = 'password_recovery_code'
         AND entity_id IN (SELECT id FROM password_recovery_codes WHERE user_id = ?))
       OR (event_type = 'recuperacion_solicitada' AND entity_type = 'password_recovery_request'
         AND entity_id IN (
           SELECT id FROM password_recovery_requests
           WHERE lower(email) = (SELECT lower(email) FROM users WHERE id = ?)
         ))
    ORDER BY created_at DESC, id DESC
    LIMIT 20
  `).all(userId, ...ACCESS_EVENTS, userId, userId, userId) as Array<{
    id: string; event_type: string; created_at: string; metadata_json: string;
  }>;
  return NextResponse.json({
    sessions,
    events: events.map((event) => ({
      id: event.id,
      event: eventLabel(event.event_type),
      eventType: event.event_type,
      createdAt: event.created_at,
      ip: eventIp(event.metadata_json),
    })),
  });
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const access = await authorize();
    if (access.response) return access.response;
    const body = await readJson<{ userId?: string; sessionId?: string }>(request);
    if (!body.userId || !body.sessionId) {
      return NextResponse.json({ error: "Cuenta y sesión requeridas." }, { status: 400 });
    }
    const database = getDatabase();
    const now = new Date().toISOString();
    let revoked = false;
    withTransaction(() => {
      const result = database.prepare(`
        UPDATE sessions SET revoked_at = ?
        WHERE id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > ?
      `).run(now, body.sessionId, body.userId, now);
      revoked = result.changes === 1;
      if (revoked) {
        auditEvent({
          actorId: access.user.id,
          actorRole: access.user.role,
          eventType: "sesion_cuenta_revocada",
          entityType: "session",
          entityId: body.sessionId,
          metadata: { revoked: true },
        });
      }
    });
    if (!revoked) return NextResponse.json({ error: "La sesión no está activa o no pertenece a esa cuenta." }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof RequestInputError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "No fue posible cerrar la sesión." }, { status: 500 });
  }
}
