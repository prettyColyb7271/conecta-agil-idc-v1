import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { assertSameOrigin, auditEvent, getCurrentUser, passwordChangeRequired, withTransaction } from "@/lib/auth";
import { getDatabase } from "@/lib/db/sqlite";
import { readJson, RequestInputError } from "@/lib/http";
import { sendEmail } from "@/lib/email";
import { enqueueZohoCrmOutbox } from "@/lib/zoho/outbox";
import { scheduleZohoDelivery } from "@/lib/zoho/adapter";

export async function GET() {
  const user = await getCurrentUser();
  const passwordResponse = passwordChangeRequired(user);
  if (passwordResponse) return passwordResponse;
  if (!user || user.role !== "coordinador_idc") return NextResponse.json({ error: "No autorizado." }, { status: 403 });
  const rows = getDatabase().prepare(
    "SELECT id, email, display_name, requested_role, status, created_at, reason FROM account_requests WHERE status = 'pendiente' ORDER BY created_at",
  ).all();
  return NextResponse.json({ requests: rows });
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    const passwordResponse = passwordChangeRequired(user);
    if (passwordResponse) return passwordResponse;
    if (!user || user.role !== "coordinador_idc") return NextResponse.json({ error: "No autorizado." }, { status: 403 });
    const body = await readJson<{ requestId?: string; action?: "approve" | "reject"; reason?: string }>(request);
    if (!body.requestId || !body.action || (body.action === "reject" && !body.reason?.trim())) {
      return NextResponse.json({ error: "La decisión y el motivo de rechazo son obligatorios." }, { status: 400 });
    }
    const database = getDatabase();
    const accountRequest = database.prepare(
      "SELECT id, user_id, email, display_name, requested_role FROM account_requests WHERE id = ? AND status = 'pendiente'",
    ).get(body.requestId) as { id: string; user_id: string; email: string; display_name: string; requested_role: string } | undefined;
    if (!accountRequest) return NextResponse.json({ error: "Solicitud no disponible." }, { status: 404 });
    let outboxId: string | null = null;
    withTransaction(() => {
      const now = new Date().toISOString();
      if (body.action === "approve") {
        database.prepare("UPDATE users SET status = 'activo', updated_at = ? WHERE id = ?").run(now, accountRequest.user_id);
        database.prepare("UPDATE account_requests SET status = 'aprobada', reviewed_by = ?, reviewed_at = ? WHERE id = ?").run(user.id, now, accountRequest.id);
        database.prepare(
          "INSERT INTO notifications (id, user_id, type, priority, title, body, created_at) VALUES (?, ?, 'account_approved', 'normal', ?, ?, ?)",
        ).run(crypto.randomUUID(), accountRequest.user_id, "Cuenta aprobada", "Tu cuenta fue aprobada por el coordinador IDC.", now);
        auditEvent({ actorId: user.id, actorRole: user.role, eventType: "aprobacion", entityType: "account_request", entityId: accountRequest.id });
        outboxId = enqueueZohoCrmOutbox(accountRequest.user_id, "contacto_crm_alta", now);
      } else {
        database.prepare("UPDATE users SET status = 'pendiente', updated_at = ? WHERE id = ?").run(now, accountRequest.user_id);
        database.prepare("UPDATE account_requests SET status = 'rechazada', reviewed_by = ?, reviewed_at = ?, reason = ? WHERE id = ?").run(user.id, now, body.reason!.trim(), accountRequest.id);
        auditEvent({ actorId: user.id, actorRole: user.role, eventType: "rechazo", entityType: "account_request", entityId: accountRequest.id, metadata: { reason: body.reason!.trim() } });
      }
    });
    if (outboxId) scheduleZohoDelivery(outboxId);
    await sendEmail({
      to: accountRequest.email,
      subject: body.action === "approve" ? "Tu cuenta fue aprobada — Conecta Ágil IDC" : "Actualización de tu solicitud — Conecta Ágil IDC",
      text: body.action === "approve"
        ? `Hola ${accountRequest.display_name}.\n\nTu cuenta fue aprobada. Ya puedes iniciar sesión en ${process.env.PUBLIC_BASE_URL?.trim() || "la plataforma Conecta Ágil IDC"}.\n`
        : `Hola ${accountRequest.display_name}.\n\nTu solicitud no fue aprobada en esta ocasión.\nMotivo: ${body.reason!.trim()}\n`,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof RequestInputError) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "No fue posible procesar la solicitud." }, { status: 500 });
  }
}
