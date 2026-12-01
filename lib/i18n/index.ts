import { en } from "./en";
import { es, type Diccionario } from "./es";

export type Idioma = "es" | "en";
export const COOKIE_IDIOMA = "conecta-idioma";

export const diccionarios: Record<Idioma, Diccionario> = { es, en };

// Cualquier valor que no sea "en" cae en español.
export function normalizarIdioma(valor: string | null | undefined): Idioma {
  return valor === "en" ? "en" : "es";
}

// Sustituye {clave} por su valor; las claves sin valor se dejan tal cual.
export function fmt(texto: string, vars: Record<string, string | number> = {}): string {
  return texto.replace(/\{(\w+)\}/g, (_, clave: string) => (clave in vars ? String(vars[clave]) : `{${clave}}`));
}

// Traduce el detalle que devuelve lib/semaforo.ts (siempre en español).
// Traduce «Gate 3 · UVIE e ingreso a CFE» y «MT»/«BT» que llegan ya armados desde el servidor.
export function gateTexto(texto: string, idioma: Idioma): string {
  if (idioma !== "en") return texto;
  const m = texto.match(/^Gate (\d+)( · .*)?$/);
  const nombre = m ? (diccionarios.en.gates as Record<string, string>)[`G${Number(m[1]) - 1}`] : undefined;
  return m && nombre ? `Gate ${m[1]} · ${nombre}` : texto;
}

export function tensionTexto(valor: string, idioma: Idioma): string {
  return idioma === "en" ? valor.replace("MT", "MV").replace("BT", "LV") : valor;
}

export function detalleSemaforo(detalle: string, idioma: Idioma): string {
  if (idioma !== "en") return detalle;
  const n = (re: RegExp) => detalle.match(re)?.[1];
  if (detalle === "Sin faltantes") return "Nothing missing";
  if (detalle === "Vence hoy") return "Due today";
  if (detalle === "Hay requisitos de otras etapas") return "There are requirements from other stages";
  if (detalle === "1 con observación") return "1 flagged";
  const atraso = n(/^(\d+) día\(s\) hábil\(es\) de atraso$/) ?? n(/^(\d+) días? hábil(?:es)? de atraso$/);
  if (atraso) return `${atraso} business day(s) overdue`;
  const faltan = n(/^(\d+) requisitos? por completar$/) ?? n(/^(\d+) requisito\(s\) por completar$/);
  if (faltan) return `${faltan} requirement(s) to complete`;
  const obs = n(/^(\d+) con observación$/);
  if (obs) return `${obs} flagged`;
  return detalle;
}

function aFecha(fecha: string | Date): Date {
  const date = fecha instanceof Date ? fecha : new Date(fecha);
  if (!Number.isFinite(date.getTime())) throw new RangeError("La fecha no es válida.");
  return date;
}

export function formatoFechaLarga(fecha: string | Date, idioma: Idioma): string {
  const date = aFecha(fecha);
  const zona = "America/Hermosillo";
  const locale = idioma === "en" ? "en-US" : "es-MX";
  const dia = new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: zona }).format(date);
  const hora = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", hour12: true, timeZone: zona }).format(date);
  return idioma === "en" ? `${dia} at ${hora}` : `${dia} a las ${hora}`;
}

export function formatoFechaCorta(fecha: string | Date, idioma: Idioma): string {
  const timeZone = typeof fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? "UTC" : "America/Hermosillo";
  return new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es-MX", { day: "2-digit", month: "2-digit", year: "numeric", timeZone }).format(aFecha(fecha));
}

export function formatoFechaHoraIdioma(fecha: string | Date, idioma: Idioma): string {
  const date = aFecha(fecha);
  const locale = idioma === "en" ? "en-US" : "es-MX";
  const day = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "America/Hermosillo",
  }).format(date);
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: idioma === "en" ? "h12" : "h23",
    timeZone: "America/Hermosillo",
  }).format(date);
  return `${day} ${time}`;
}
