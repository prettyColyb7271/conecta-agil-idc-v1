import { connection, NextResponse } from "next/server";
import { getAdapters } from "@/lib/adapters";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const LOOPBACK_IPS = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

function isLocalHost(value: string | null): boolean {
  if (!value) return false;
  try {
    return LOCAL_HOSTS.has(new URL(`http://${value.split(",")[0].trim()}`).hostname);
  } catch {
    return false;
  }
}

// Los conteos de tablas solo se muestran a quien entra desde la misma computadora.
// Next agrega x-forwarded-* también a las solicitudes locales, así que se revisa
// su valor: detrás de un túnel (Tailscale Funnel, Cloudflare) llegan el host
// público y la IP del visitante, y la respuesta queda sin conteos.
function isLocalRequest(request: Request): boolean {
  if (request.headers.get("forwarded")) return false;
  if (!isLocalHost(request.headers.get("host"))) return false;
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedHost && !isLocalHost(forwardedHost)) return false;
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor && !forwardedFor.split(",").every((ip) => LOOPBACK_IPS.has(ip.trim()))) return false;
  return true;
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
