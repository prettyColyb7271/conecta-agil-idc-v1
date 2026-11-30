export type EstadoPlazo = "entiempo" | "riesgo" | "atrasado";

export type Inhabiles = Iterable<string>;

export function fechaClaveHermosi(fecha: string | Date): string {
  const date = fecha instanceof Date ? fecha : typeof fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ? new Date(`${fecha}T12:00:00.000Z`)
    : new Date(fecha);
  if (!Number.isFinite(date.getTime())) throw new RangeError("La fecha no es válida.");
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Hermosillo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function esDiaHabil(fecha: string | Date, inhabiles: Inhabiles = []): boolean {
  const key = fechaClaveHermosi(fecha);
  if (new Set(Array.from(inhabiles)).has(key)) return false;
  const day = new Date(`${key}T12:00:00.000Z`).getUTCDay();
  return day !== 0 && day !== 6;
}

export function sumarDiasHabiles(inicio: string | Date, n: number, inhabiles: Inhabiles = []): string {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError("Los días deben ser un entero no negativo.");
  let key = fechaClaveHermosi(inicio);
  let restantes = n;
  while (restantes > 0) {
    const date = new Date(`${key}T12:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    const next = date.toISOString().slice(0, 10);
    key = next;
    if (esDiaHabil(next, inhabiles)) restantes -= 1;
  }
  return key;
}

export function diasHabilesTranscurridos(inicio: string | Date, hoy: string | Date, inhabiles: Inhabiles = []): number {
  const inicioKey = fechaClaveHermosi(inicio);
  const hoyKey = fechaClaveHermosi(hoy);
  if (hoyKey < inicioKey) return 0;
  const actual = new Date(`${inicioKey}T12:00:00.000Z`);
  const fin = new Date(`${hoyKey}T12:00:00.000Z`);
  let count = 0;
  while (actual <= fin) {
    const key = actual.toISOString().slice(0, 10);
    if (esDiaHabil(key, inhabiles)) count += 1;
    actual.setUTCDate(actual.getUTCDate() + 1);
  }
  return count;
}

export function plazoGate(
  gate: { inicio_at?: string | null; plazo_dias_habiles?: number | null },
  hoy: string | Date,
  inhabiles: Inhabiles = [],
): { dias: number; transcurridos: number; vence: string | null; estado: EstadoPlazo } {
  const dias = gate.plazo_dias_habiles ?? 0;
  if (!gate.inicio_at || !Number.isInteger(dias) || dias < 1) {
    return { dias, transcurridos: 0, vence: null, estado: "entiempo" };
  }
  const transcurridos = diasHabilesTranscurridos(gate.inicio_at, hoy, inhabiles);
  const vence = sumarDiasHabiles(gate.inicio_at, esDiaHabil(gate.inicio_at, inhabiles) ? dias - 1 : dias, inhabiles);
  const estado: EstadoPlazo = transcurridos > dias ? "atrasado" : transcurridos === dias ? "riesgo" : "entiempo";
  return { dias, transcurridos, vence, estado };
}

export function totalExpediente(
  inicioG0: string | null | undefined,
  hoy: string | Date,
  sumaPlazos: number,
  inhabiles: Inhabiles = [],
): { dias: number; transcurridos: number } {
  const transcurridos = inicioG0 ? diasHabilesTranscurridos(inicioG0, hoy, inhabiles) : 0;
  return { dias: sumaPlazos, transcurridos };
}

export function validarPlazos(plazos: Array<{ gate_code: string; dias_habiles: number }>): { ok: true } | { ok: false; error: string } {
  const codes = ["G0", "G1", "G2", "G3", "G4", "G5", "G6", "G7"];
  if (!Array.isArray(plazos) || plazos.length !== 8) return { ok: false, error: "Debes incluir los 8 Gates." };
  const seen = new Set<string>();
  let total = 0;
  for (const item of plazos) {
    if (!codes.includes(item.gate_code) || seen.has(item.gate_code)) return { ok: false, error: "Los 8 Gates deben estar presentes una sola vez." };
    seen.add(item.gate_code);
    if (!Number.isInteger(item.dias_habiles) || item.dias_habiles < 1 || item.dias_habiles > 20) {
      return { ok: false, error: "Cada plazo debe ser un entero de 1 a 20 días hábiles." };
    }
    total += item.dias_habiles;
  }
  if (total > 22) return { ok: false, error: "El total supera 22 días hábiles." };
  return { ok: true };
}
