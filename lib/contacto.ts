import { fechaClaveHermosi } from "./plazos";

export type BloqueHorario = { dias: number[]; desde: string; hasta: string };
export type ContactoIdc = {
  telefono: string;
  whatsapp: string;
  correo: string;
  direccion: string;
  horario: BloqueHorario[];
  respuestaHorasHabiles: number | null;
};

export const CONTACTO_VACIO: ContactoIdc = { telefono: "", whatsapp: "", correo: "", direccion: "", horario: [], respuestaHorasHabiles: null };

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;
const NOMBRE_DIA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const ABREVIATURA_DIA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const ABREVIATURA_DIA_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const aMinutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));
const digitos = (valor: string) => valor.replace(/\D/g, "");

// Todo campo inválido se trata como vacío y se reporta con `avisar`, sin lanzar.
export function validarContacto(entrada: unknown, avisar: (mensaje: string) => void = () => {}): ContactoIdc {
  const origen = entrada && typeof entrada === "object" && !Array.isArray(entrada) ? entrada as Record<string, unknown> : {};
  if (entrada !== undefined && origen !== entrada) avisar("El archivo de contacto no es un objeto; se ignora.");
  const texto = (campo: string, valido: (valor: string) => boolean = () => true) => {
    const valor = origen[campo];
    if (valor === undefined || valor === "") return "";
    if (typeof valor !== "string" || !valido(valor.trim())) { avisar(`Campo «${campo}» inválido; se ignora.`); return ""; }
    return valor.trim();
  };
  const telefonoValido = (valor: string) => /^[+\d\s().-]+$/.test(valor) && digitos(valor).length >= 7 && digitos(valor).length <= 15;
  const resultado: ContactoIdc = {
    telefono: texto("telefono", telefonoValido),
    whatsapp: texto("whatsapp", telefonoValido),
    correo: texto("correo", (valor) => /^[^\s@]+@[^\s@]+$/.test(valor)),
    direccion: texto("direccion"),
    horario: [],
    respuestaHorasHabiles: null,
  };
  const horas = origen.respuestaHorasHabiles;
  if (horas !== undefined && horas !== null) {
    if (typeof horas === "number" && Number.isInteger(horas) && horas > 0) resultado.respuestaHorasHabiles = horas;
    else avisar("Campo «respuestaHorasHabiles» inválido; se ignora.");
  }
  const horario = origen.horario;
  if (horario !== undefined) {
    const bloques = Array.isArray(horario) ? horario : null;
    const validos = bloques?.every((bloque) => {
      if (!bloque || typeof bloque !== "object") return false;
      const { dias, desde, hasta } = bloque as Record<string, unknown>;
      return Array.isArray(dias) && dias.length > 0 && dias.every((dia) => Number.isInteger(dia) && dia >= 1 && dia <= 7) &&
        typeof desde === "string" && typeof hasta === "string" && HORA.test(desde) && HORA.test(hasta) && aMinutos(desde) < aMinutos(hasta);
    });
    if (bloques && validos) resultado.horario = bloques.map((bloque) => ({ dias: [...new Set((bloque as BloqueHorario).dias)].sort(), desde: (bloque as BloqueHorario).desde, hasta: (bloque as BloqueHorario).hasta }));
    else avisar("Campo «horario» inválido; se ignora.");
  }
  return resultado;
}

export function hayContacto(datos: Pick<ContactoIdc, "telefono" | "whatsapp" | "correo">): boolean {
  return Boolean(datos.telefono || datos.whatsapp || datos.correo);
}

// Sin prefijo internacional se asume México (+52), donde opera IDC.
function conPais(valor: string) {
  const solo = digitos(valor);
  return valor.trim().startsWith("+") || solo.length > 10 ? solo : `52${solo}`;
}
export const telHref = (telefono: string) => `tel:+${conPais(telefono)}`;
export const whatsappHref = (whatsapp: string) => `https://wa.me/${conPais(whatsapp)}`;

function ubicarHermosillo(ahora: Date) {
  const fecha = fechaClaveHermosi(ahora);
  const partes = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Hermosillo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(ahora).map(({ type, value }) => [type, value]));
  return { fecha, minutos: Number(partes.hour) * 60 + Number(partes.minute) };
}

const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00.000Z`).getUTCDay() || 7;
function sumarDias(fecha: string, dias: number) {
  const date = new Date(`${fecha}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + dias);
  return date.toISOString().slice(0, 10);
}

export function estaEnHorario(datos: Pick<ContactoIdc, "horario">, ahora: Date, diasInhabiles: Iterable<string> = []): boolean {
  if (!datos.horario.length) return true;
  const { fecha, minutos } = ubicarHermosillo(ahora);
  if (new Set(diasInhabiles).has(fecha)) return false;
  const dia = diaSemana(fecha);
  return datos.horario.some((bloque) => bloque.dias.includes(dia) && minutos >= aMinutos(bloque.desde) && minutos < aMinutos(bloque.hasta));
}

const NOMBRE_DIA_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const horaLegible = (hora: string) => `${Number(hora.slice(0, 2))}:${hora.slice(3)}`;

export function siguienteApertura(datos: Pick<ContactoIdc, "horario">, ahora: Date, diasInhabiles: Iterable<string> = [], idioma: "es" | "en" = "es"): string | null {
  if (!datos.horario.length) return null;
  const inhabiles = new Set(diasInhabiles);
  const { fecha: hoy, minutos } = ubicarHermosillo(ahora);
  for (let desplazamiento = 0; desplazamiento <= 21; desplazamiento += 1) {
    const fecha = sumarDias(hoy, desplazamiento);
    if (inhabiles.has(fecha)) continue;
    const dia = diaSemana(fecha);
    const inicios = datos.horario.filter((bloque) => bloque.dias.includes(dia) && (desplazamiento > 0 || aMinutos(bloque.desde) > minutos)).map((bloque) => bloque.desde).sort();
    if (!inicios.length) continue;
    const cuando = idioma === "en"
      ? (desplazamiento === 0 ? "today" : desplazamiento === 1 ? "tomorrow" : `on ${NOMBRE_DIA_EN[dia - 1]}`)
      : (desplazamiento === 0 ? "hoy" : desplazamiento === 1 ? "mañana" : `el ${NOMBRE_DIA[dia - 1]}`);
    return `${cuando} ${idioma === "en" ? "at" : "a las"} ${horaLegible(inicios[0])}`;
  }
  return null;
}

export function textoHorario(datos: Pick<ContactoIdc, "horario">, idioma: "es" | "en" = "es"): string {
  const abreviaturas = idioma === "en" ? ABREVIATURA_DIA_EN : ABREVIATURA_DIA;
  return datos.horario.map((bloque) => {
    const rangos: number[][] = [];
    for (const dia of bloque.dias) {
      const ultimo = rangos.at(-1);
      if (ultimo && ultimo.at(-1) === dia - 1) ultimo.push(dia);
      else rangos.push([dia]);
    }
    const dias = rangos.map((rango) => rango.length === 1 ? abreviaturas[rango[0] - 1]
      : rango.length === 2 ? `${abreviaturas[rango[0] - 1]} ${idioma === "en" ? "and" : "y"} ${idioma === "en" ? abreviaturas[rango[1] - 1] : abreviaturas[rango[1] - 1].toLowerCase()}`
        : `${abreviaturas[rango[0] - 1]} ${idioma === "en" ? "to" : "a"} ${idioma === "en" ? abreviaturas[rango.at(-1)! - 1] : abreviaturas[rango.at(-1)! - 1].toLowerCase()}`).join(", ");
    return idioma === "en"
      ? `${dias}, ${horaLegible(bloque.desde)} to ${horaLegible(bloque.hasta)}`
      : `${dias} de ${horaLegible(bloque.desde)} a ${horaLegible(bloque.hasta)}`;
  }).join("; ");
}
