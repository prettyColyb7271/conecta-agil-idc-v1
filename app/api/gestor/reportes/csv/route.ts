import { NextResponse } from "next/server";
import { getAppMode } from "@/lib/adapters/config";
import { auditEvent, getCurrentUser, passwordChangeRequired } from "@/lib/auth";
import { cargarReporte } from "@/lib/reportes-datos";
import { getIdioma } from "@/lib/i18n/servidor";
import { construirCsv, leerFiltrosReporte, nombreArchivoCsv, rangoPeriodo } from "@/lib/reportes";

const SIN_CACHE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const filtros = leerFiltrosReporte(Object.fromEntries(new URL(request.url).searchParams));
  const local = getAppMode() === "local";
  const user = local ? await getCurrentUser() : null;
  if (local) {
    const passwordResponse = passwordChangeRequired(user);
    if (passwordResponse) return passwordResponse;
    if (!user || user.role !== "coordinador_idc") return NextResponse.json({ error: "No autorizado." }, { status: 403, headers: SIN_CACHE });
  }
  const datos = await cargarReporte(user, filtros);
  if (local && user) {
    const { desde, hasta } = rangoPeriodo(filtros, datos.hoy);
    // La bitácora guarda quién exportó y con qué filtros, nunca el contenido.
    auditEvent({
      actorId: user.id,
      actorRole: user.role,
      eventType: "reporte_exportado",
      entityType: "reporte",
      metadata: { periodo: filtros.periodo, desde, hasta, responsable: filtros.responsable || null, tension: filtros.tension, filas: datos.filtrados.length },
    });
  }
  return new NextResponse(construirCsv(datos.filtrados, await getIdioma()), {
    headers: {
      ...SIN_CACHE,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nombreArchivoCsv(datos.hoy)}"`,
    },
  });
}
