import { NextResponse } from "next/server";
import { getAppMode } from "@/lib/adapters/config";
import { getCurrentUser, passwordChangeRequired } from "@/lib/auth";
import { buscarExpedientes } from "@/lib/data/expedientes";
import { buscarEnFilas } from "@/lib/listado-expedientes";

const SIN_CACHE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams.get("q") ?? "";
  if (getAppMode() !== "local") {
    // Demo: solo datos ficticios, sin SQLite.
    const demo = await import("@/data/mock");
    return NextResponse.json({ resultados: buscarEnFilas(demo.filasListadoDemo, q) }, { headers: SIN_CACHE });
  }
  const user = await getCurrentUser();
  const passwordResponse = passwordChangeRequired(user);
  if (passwordResponse) return passwordResponse;
  if (!user || user.role !== "coordinador_idc") return NextResponse.json({ error: "No autorizado." }, { status: 403 });
  return NextResponse.json({ resultados: buscarExpedientes(user, q) }, { headers: SIN_CACHE });
}
