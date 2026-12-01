import "server-only";
import { getAppMode } from "@/lib/adapters/config";
import type { AuthUser } from "@/lib/auth";
import { filaDesdeExpediente, type FilaExpediente } from "@/lib/listado-expedientes";

// Filas del Gestor IDC: en local salen de SQLite con la visibilidad de listExpedientes; en demo, de datos ficticios.
export async function cargarFilasGestor(user: AuthUser | null): Promise<{ filas: FilaExpediente[]; usuarioId: string }> {
  if (getAppMode() !== "local" || !user) {
    const demo = await import("@/data/mock");
    return { filas: demo.filasListadoDemo, usuarioId: demo.GESTOR_DEMO_ID };
  }
  const { listExpedientes } = await import("@/lib/data/expedientes");
  const { diasInhabilesConfigurados } = await import("@/lib/plazos-db");
  const hoy = new Date();
  const inhabiles = diasInhabilesConfigurados();
  return { filas: listExpedientes(user).map((expediente) => filaDesdeExpediente(expediente, hoy, inhabiles)), usuarioId: user.id };
}
