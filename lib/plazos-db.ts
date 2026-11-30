import "server-only";
import { getDatabase } from "@/lib/db/sqlite";

export function diasInhabilesConfigurados(): string[] {
  return getDatabase().prepare("SELECT fecha FROM dias_inhabiles ORDER BY fecha").all()
    .map((row) => String((row as { fecha: string }).fecha));
}

export function plazosConfigurados(): Record<string, number> {
  const rows = getDatabase().prepare("SELECT gate_code, dias_habiles FROM gate_plazos").all() as Array<{ gate_code: string; dias_habiles: number }>;
  return Object.fromEntries(rows.map((row) => [row.gate_code, row.dias_habiles]));
}

export function totalPlazosConfigurados(): number {
  const row = getDatabase().prepare("SELECT COALESCE(SUM(dias_habiles), 0) AS total FROM gate_plazos").get() as { total: number };
  return Number(row.total);
}
