import "server-only";

import { NextResponse } from "next/server";
import { getAppMode } from "@/lib/adapters/config";
import { getCurrentUser, mfaEnabled, passwordChangeRequired, verifyUserTotp, type AuthUser } from "@/lib/auth";
import { getDatabase } from "@/lib/db/sqlite";

export async function authorizeLocalIntegrationAdmin(options: {
  requireRecentMfa: boolean;
  code?: unknown;
}): Promise<{ user: AuthUser | null; response: NextResponse | null }> {
  if (getAppMode() !== "local") {
    return { user: null, response: NextResponse.json({ error: "La administración local no está disponible en modo demo." }, { status: 404 }) };
  }
  const user = await getCurrentUser();
  const passwordResponse = passwordChangeRequired(user);
  if (passwordResponse) return { user: null, response: passwordResponse };
  if (!user || user.role !== "admin_seguridad") {
    return { user: null, response: NextResponse.json({ error: "No autorizado." }, { status: 403 }) };
  }
  if (!mfaEnabled(user.id)) {
    return { user: null, response: NextResponse.json({ error: "Debes vincular MFA antes de continuar.", mfaRequired: true }, { status: 403 }) };
  }
  if (!options.requireRecentMfa) return { user, response: null };

  const session = getDatabase().prepare(`
    SELECT mfa_recent_verified_at
    FROM sessions
    WHERE id = ? AND user_id = ? AND revoked_at IS NULL
  `).get(user.sessionId, user.id) as { mfa_recent_verified_at: string | null } | undefined;
  const verifiedAt = session?.mfa_recent_verified_at ? Date.parse(session.mfa_recent_verified_at) : Number.NaN;
  if (Number.isFinite(verifiedAt) && Date.now() - verifiedAt >= 0 && Date.now() - verifiedAt <= 5 * 60 * 1000) {
    return { user, response: null };
  }
  if (typeof options.code !== "string" || !/^\d{6}$/.test(options.code)) {
    return { user: null, response: NextResponse.json({ error: "Confirma la operación con OneAuth.", mfaRequired: true }, { status: 428 }) };
  }
  if (!verifyUserTotp(user.id, options.code)) {
    return { user: null, response: NextResponse.json({ error: "El código de OneAuth no es válido o ya se utilizó." }, { status: 401 }) };
  }
  getDatabase().prepare("UPDATE sessions SET mfa_recent_verified_at = ? WHERE id = ? AND user_id = ?").run(new Date().toISOString(), user.sessionId, user.id);
  return { user, response: null };
}
