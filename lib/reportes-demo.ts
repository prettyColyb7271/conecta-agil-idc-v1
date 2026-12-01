import type { ExpedienteReporte, GateCerrado } from "@/lib/reportes";

export const RESPONSABLE_DEMO_ID = "demo-gestor";
export const PLAZOS_DEMO: Record<string, number> = { G0: 1, G1: 5, G2: 2, G3: 2, G4: 6, G5: 2, G6: 2, G7: 2 };

const DIA_MS = 24 * 60 * 60 * 1000;

function hace(hoy: Date, dias: number): string {
  const fecha = new Date(hoy.getTime() - dias * DIA_MS);
  fecha.setUTCHours(18, 0, 0, 0);
  return fecha.toISOString();
}

// Gates cerrados de forma consecutiva a partir del alta; cada uno dura los días naturales indicados.
function cerrados(hoy: Date, alta: number, duraciones: number[]): GateCerrado[] {
  let inicio = alta;
  return duraciones.map((duracion, index) => {
    const fila = { gate: index + 1, inicio: hace(hoy, inicio), cierre: hace(hoy, inicio - duracion) };
    inicio -= duracion;
    return fila;
  });
}

// Datos ficticios para la demo: nada sale de SQLite ni de clientes reales.
export function reporteDemo(hoy: Date): ExpedienteReporte[] {
  const base = { responsableId: RESPONSABLE_DEMO_ID, responsable: "Gestor IDC Demo", tension: "MT" as const };
  return [
    { ...base, id: "IDC-2026-021", folio: "IDC-2026-021", cliente: "Industrias Ejemplo S.A. de C.V.", alta: hace(hoy, 12), gate: 3, dia: 4, plazo: 4, estatus: "riesgo", atraso: 0, terminado: null, gatesCerrados: cerrados(hoy, 12, [1, 5]) },
    { ...base, id: "IDC-2026-017", folio: "IDC-2026-017", cliente: "Parque Norte S.A.", alta: hace(hoy, 30), gate: 5, dia: 6, plazo: 4, estatus: "atrasado", atraso: 2, terminado: null, gatesCerrados: cerrados(hoy, 30, [1, 6, 3, 3]) },
    { ...base, id: "IDC-2026-014", folio: "IDC-2026-014", cliente: "Logística Sonora S.A.", alta: hace(hoy, 26), gate: 6, dia: 2, plazo: 3, estatus: "entiempo", atraso: 0, terminado: null, gatesCerrados: cerrados(hoy, 26, [1, 5, 3, 3, 7, 3]) },
    { ...base, id: "IDC-2026-011", folio: "IDC-2026-011", cliente: "Comercial Ejemplo S.A.", alta: hace(hoy, 20), gate: 2, dia: 5, plazo: 2, estatus: "atrasado", atraso: 3, terminado: null, gatesCerrados: cerrados(hoy, 20, [1]) },
    { ...base, id: "IDC-2026-009", folio: "IDC-2026-009", cliente: "Despacho Ejemplo", alta: hace(hoy, 48), gate: 8, dia: null, plazo: null, estatus: "entiempo", atraso: 0, terminado: hace(hoy, 2), gatesCerrados: cerrados(hoy, 48, [1, 6, 3, 4, 8, 3, 3, 3]) },
    { ...base, id: "IDC-2026-006", folio: "IDC-2026-006", cliente: "Ferretería Demo S.A.", alta: hace(hoy, 55), gate: 8, dia: null, plazo: null, estatus: "entiempo", atraso: 0, terminado: hace(hoy, 9), gatesCerrados: cerrados(hoy, 55, [1, 5, 2, 3, 7, 3, 3, 3]) },
    { ...base, id: "IDC-2026-023", folio: "IDC-2026-023", cliente: "Taller Ficticio S.A.", alta: hace(hoy, 3), gate: 1, dia: 2, plazo: 5, estatus: "riesgo", atraso: 0, terminado: null, gatesCerrados: [] },
  ];
}
