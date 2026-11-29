type ExpedienteMensual = {
  created_at: string;
  gates: Array<{ gate_code: string; status: string; closed_at: string | null }>;
  external_events?: Array<{ event_type: string; event_date: string }>;
};

export type MesIndicadores = {
  year: number;
  month: number;
  registrados: number;
  cerrados: number;
  incompletos: number;
};

function mesHermosillo(value: string | Date): { year: number; month: number } {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new RangeError("Fecha de indicador inválida.");
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new RangeError("Fecha de indicador inválida.");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Hermosillo", year: "numeric", month: "numeric" }).formatToParts(date);
  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
  };
}

export function indicadoresMensuales(expedientes: ExpedienteMensual[], now = new Date()): {
  meses: MesIndicadores[];
  yearActual: number;
  mesActual: number;
} {
  const actual = mesHermosillo(now);
  const counts = new Map<string, Pick<MesIndicadores, "registrados" | "cerrados" | "incompletos">>();
  let firstYear = actual.year;
  function add(value: string, field: "registrados" | "cerrados" | "incompletos") {
    const { year, month } = mesHermosillo(value);
    if (year > actual.year) return;
    firstYear = Math.min(firstYear, year);
    const key = `${year}-${month}`;
    const count = counts.get(key) ?? { registrados: 0, cerrados: 0, incompletos: 0 };
    count[field] += 1;
    counts.set(key, count);
  }
  for (const expediente of expedientes) {
    add(expediente.created_at, "registrados");
    const cierre = expediente.gates.find((gate) => gate.gate_code === "G7" && gate.status === "cerrado");
    if (cierre?.closed_at) add(cierre.closed_at, "cerrados");
    for (const event of expediente.external_events ?? []) {
      if (event.event_type === "cfe_incompleto") add(event.event_date, "incompletos");
    }
  }
  if (counts.size === 0) firstYear = Math.min(2026, actual.year);
  const meses: MesIndicadores[] = [];
  for (let year = firstYear; year <= actual.year; year++) {
    for (let month = 1; month <= 12; month++) {
      meses.push({ year, month, ...(counts.get(`${year}-${month}`) ?? { registrados: 0, cerrados: 0, incompletos: 0 }) });
    }
  }
  return { meses, yearActual: actual.year, mesActual: actual.month };
}
