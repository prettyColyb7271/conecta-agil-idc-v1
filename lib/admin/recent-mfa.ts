import { getDatabase } from "@/lib/db/sqlite";
import { verifyUserTotp } from "@/lib/auth";

export type RecentMfaResult = "recent" | "required" | "invalid";

export function verifyRecentMfa(userId: string, sessionId: string, code?: string): RecentMfaResult {
  const database = getDatabase();
  const session = database.prepare(
    "SELECT mfa_recent_verified_at FROM sessions WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
  ).get(sessionId, userId) as { mfa_recent_verified_at: string | null } | undefined;
  const verifiedAt = session?.mfa_recent_verified_at ? Date.parse(session.mfa_recent_verified_at) : NaN;
  const elapsed = Date.now() - verifiedAt;
  if (Number.isFinite(verifiedAt) && elapsed >= 0 && elapsed <= 5 * 60 * 1000) return "recent";
  if (!code) return "required";
  if (typeof code !== "string") return "invalid";
  if (!verifyUserTotp(userId, code.trim())) return "invalid";
  database.prepare(
    "UPDATE sessions SET mfa_recent_verified_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL",
  ).run(new Date().toISOString(), sessionId, userId);
  return "recent";
}
