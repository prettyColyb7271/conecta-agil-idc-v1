import { connection, NextResponse } from "next/server";
import { getAdapters } from "@/lib/adapters";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

// Los conteos de tablas solo se muestran a quien entra desde la misma computadora.
// Detrás de un túnel (Tailscale Funnel, Cloudflare) llega el host público o
// X-Forwarded-For, y la respuesta queda sin conteos.
function isLocalRequest(request: Request): boolean {
  if (request.headers.get("x-forwarded-for") || request.headers.get("x-forwarded-host") || request.headers.get("forwarded")) return false;
  const host = request.headers.get("host");
  if (!host) return false;
  try {
    return LOCAL_HOSTS.has(new URL(`http://${host}`).hostname);
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  await connection();
  const adapters = await getAdapters();
  const health = await adapters.db.health();

  const response: {
    modo: string;
    db: string;
    ok: boolean;
    schemaVersion?: number;
    counts?: Record<string, number>;
  } = {
    modo: adapters.mode,
    db: adapters.db.kind,
    ok: health.ok,
  };
  if (adapters.mode === "local") {
    response.schemaVersion = await adapters.db.schemaVersion();
    if (isLocalRequest(request)) response.counts = (await adapters.db.tableCounts()) as Record<string, number>;
  }
  return NextResponse.json(response);
}
