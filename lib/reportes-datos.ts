import "server-only";
import { getAppMode } from "@/lib/adapters/config";
import type { AuthUser } from "@/lib/auth";
import { calcularReporte, filtrarReporte, reporteDesdeExpediente, type ExpedienteReporte, type FiltrosReporte, type Reporte } from "@/lib/reportes";
import { PLAZOS_DEMO, reporteDemo, RESPONSABLE_DEMO_ID } from "@/lib/reportes-demo";

export type DatosReporte = {
  hoy: Date;
  usuarioId: string;
  todos: ExpedienteReporte[];
  filtrados: ExpedienteReporte[];
  reporte: Reporte;
  responsables: Array<{ id: string; nombre: string }>;
};

// En local sale de SQLite con la visibilidad de listExpedientes; en demo, de datos ficticios sin abrir la base.
export async function cargarReporte(user: AuthUser | null, filtros: FiltrosReporte): Promise<DatosReporte> {
  const hoy = new Date();
  let todos: ExpedienteReporte[];
  let plazos: Record<string, number>;
  let inhabiles: string[];
  let usuarioId: string;
  if (getAppMode() !== "local" || !user) {
    todos = reporteDemo(hoy);
    plazos = PLAZOS_DEMO;
    inhabiles = [];
    usuarioId = RESPONSABLE_DEMO_ID;
  } else {
    const { listExpedientes } = await import("@/lib/data/expedientes");
    const { diasInhabilesConfigurados, plazosConfigurados } = await import("@/lib/plazos-db");
    inhabiles = diasInhabilesConfigurados();
    plazos = plazosConfigurados();
    todos = listExpedientes(user).map((expediente) => reporteDesdeExpediente(expediente, hoy, inhabiles));
    usuarioId = user.id;
  }
  const filtrados = filtrarReporte(todos, filtros, hoy, usuarioId);
  const mapa = new Map<string, string>();
  for (const item of todos) if (item.responsableId && item.responsable) mapa.set(item.responsableId, item.responsable);
  return {
    hoy,
    usuarioId,
    todos,
    filtrados,
    reporte: calcularReporte(filtrados, plazos, inhabiles),
    responsables: [...mapa.entries()].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre)),
  };
}
