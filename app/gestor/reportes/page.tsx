import { redirect } from "next/navigation";
import ReporteGestor from "@/components/ReporteGestor";
import { PageHeading } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { leerFiltrosReporte } from "@/lib/reportes";
import { cargarReporte } from "@/lib/reportes-datos";
import "@/app/reportes-impresion.css";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole("coordinador_idc");
  if (user?.mustChangePassword) redirect("/cambiar-contrasena");
  const filtros = leerFiltrosReporte(await searchParams);
  const datos = await cargarReporte(user, filtros);
  return <>
    <div data-sin-impresion><PageHeading title="Reportes" description="Avance por Gate, tiempos contra plazo, retrasos y total del trámite contra la meta de 22 días hábiles." /></div>
    <ReporteGestor filtros={filtros} reporte={datos.reporte} responsables={datos.responsables} usuarioId={datos.usuarioId} hoy={datos.hoy} />
  </>;
}
