import type { Estatus } from "@/data/mock";
import type { ExpedienteView } from "@/lib/data/expedientes";
import { ETAPAS } from "@/lib/etapas";
import { formatoFecha } from "@/lib/fechas";
import { filaDesdeExpediente, nombreGate } from "@/lib/listado-expedientes";
import { diccionarios, gateTexto, tensionTexto, type Idioma } from "@/lib/i18n";
import { diasHabilesTranscurridos, fechaClaveHermosi, type Inhabiles } from "@/lib/plazos";

export const META_DIAS_HABILES = 22;

export type PeriodoReporte = "mes" | "mes_anterior" | "90d" | "anio" | "rango";

export type FiltrosReporte = {
  periodo: PeriodoReporte;
  desde: string;
  hasta: string;
  responsable: string;
  tension: "MT" | "BT" | null;
};

export type GateCerrado = { gate: number; inicio: string; cierre: string };

export type ExpedienteReporte = {
  id: string;
  folio: string;
  cliente: string;
  tension: "MT" | "BT";
  responsableId: string | null;
  responsable: string | null;
  alta: string;
  gate: number;
  dia: number | null;
  plazo: number | null;
  estatus: Estatus;
  atraso: number;
  terminado: string | null;
  gatesCerrados: GateCerrado[];
};

type Parametros = Record<string, string | string[] | undefined>;

const PERIODOS: readonly PeriodoReporte[] = ["mes", "mes_anterior", "90d", "anio", "rango"];

function primero(valor: string | string[] | undefined): string {
  return (Array.isArray(valor) ? valor[0] : valor) ?? "";
}

function fechaValida(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const fecha = new Date(`${texto}T12:00:00.000Z`);
  return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === texto;
}

export function leerFiltrosReporte(parametros: Parametros): FiltrosReporte {
  const periodo = primero(parametros.periodo) as PeriodoReporte;
  const tension = primero(parametros.tension);
  let desde = primero(parametros.desde);
  let hasta = primero(parametros.hasta);
  let elegido: PeriodoReporte = PERIODOS.includes(periodo) ? periodo : "anio";
  if (elegido === "rango") {
    if (fechaValida(desde) && fechaValida(hasta)) {
      if (desde > hasta) [desde, hasta] = [hasta, desde];
    } else {
      elegido = "anio";
    }
  }
  if (elegido !== "rango") {
    desde = "";
    hasta = "";
  }
  return {
    periodo: elegido,
    desde,
    hasta,
    responsable: primero(parametros.responsable).slice(0, 64),
    tension: tension === "MT" || tension === "BT" ? tension : null,
  };
}

function sumarDias(clave: string, dias: number): string {
  const fecha = new Date(`${clave}T12:00:00.000Z`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}

export function rangoPeriodo(filtros: FiltrosReporte, hoy: Date): { desde: string; hasta: string } {
  const hoyClave = fechaClaveHermosi(hoy);
  const [anio, mes] = hoyClave.split("-").map(Number);
  switch (filtros.periodo) {
    case "mes":
      return { desde: `${anio}-${String(mes).padStart(2, "0")}-01`, hasta: hoyClave };
    case "mes_anterior": {
      const inicioMes = `${anio}-${String(mes).padStart(2, "0")}-01`;
      const hasta = sumarDias(inicioMes, -1);
      return { desde: `${hasta.slice(0, 8)}01`, hasta };
    }
    case "90d":
      return { desde: sumarDias(hoyClave, -89), hasta: hoyClave };
    case "rango":
      return { desde: filtros.desde, hasta: filtros.hasta };
    default:
      return { desde: `${anio}-01-01`, hasta: hoyClave };
  }
}

export function etiquetaPeriodo(filtros: FiltrosReporte, hoy: Date, idioma: Idioma = "es"): string {
  const { desde, hasta } = rangoPeriodo(filtros, hoy);
  const r = diccionarios[idioma].reportes;
  const nombres: Record<PeriodoReporte, string> = { mes: r.periodoMes, mes_anterior: r.periodoMesAnterior, "90d": r.periodo90, anio: r.periodoAnio, rango: r.periodoRango };
  return `${nombres[filtros.periodo]} (${r.rangoAl.replace("{desde}", formatoFecha(desde)).replace("{hasta}", formatoFecha(hasta))})`;
}

export function parametrosReporte(filtros: FiltrosReporte): string {
  const parametros = new URLSearchParams();
  parametros.set("periodo", filtros.periodo);
  if (filtros.periodo === "rango") {
    parametros.set("desde", filtros.desde);
    parametros.set("hasta", filtros.hasta);
  }
  if (filtros.responsable) parametros.set("responsable", filtros.responsable);
  if (filtros.tension) parametros.set("tension", filtros.tension);
  return parametros.toString();
}

export function hayFiltrosReporte(filtros: FiltrosReporte): boolean {
  return filtros.periodo !== "anio" || filtros.responsable !== "" || filtros.tension !== null;
}

// Reutiliza plazoGate y semaforoExpediente de B3 a través de filaDesdeExpediente.
export function reporteDesdeExpediente(expediente: ExpedienteView, hoy: Date, inhabiles: Inhabiles): ExpedienteReporte {
  const fila = filaDesdeExpediente(expediente, hoy, inhabiles);
  const indiceGate = (codigo: string) => ETAPAS.findIndex((etapa) => etapa.code === codigo) + 1;
  const terminado = expediente.gates.find((gate) => gate.gate_code === ETAPAS[ETAPAS.length - 1].code && gate.status === "cerrado")?.closed_at ?? null;
  return {
    id: expediente.id,
    folio: expediente.folio,
    cliente: expediente.cliente_nombre,
    tension: expediente.nivel_tension,
    responsableId: expediente.gestor_id,
    responsable: expediente.gestor_nombre,
    alta: expediente.created_at,
    gate: fila.gate,
    dia: fila.dia,
    plazo: fila.plazo,
    estatus: fila.estatus,
    atraso: fila.dia !== null && fila.plazo !== null ? Math.max(0, fila.dia - fila.plazo) : 0,
    terminado,
    gatesCerrados: expediente.gates
      .filter((gate) => gate.status === "cerrado" && gate.closed_at && gate.inicio_at)
      .map((gate) => ({ gate: indiceGate(gate.gate_code), inicio: gate.inicio_at as string, cierre: gate.closed_at as string })),
  };
}

export function filtrarReporte(expedientes: ExpedienteReporte[], filtros: FiltrosReporte, hoy: Date, usuarioId: string | null): ExpedienteReporte[] {
  const { desde, hasta } = rangoPeriodo(filtros, hoy);
  return expedientes.filter((item) => {
    const alta = fechaClaveHermosi(item.alta);
    if (alta < desde || alta > hasta) return false;
    if (filtros.tension && item.tension !== filtros.tension) return false;
    if (filtros.responsable === "mis") return Boolean(usuarioId) && item.responsableId === usuarioId;
    if (filtros.responsable && item.responsableId !== filtros.responsable) return false;
    return true;
  });
}

export type TiempoGate = { gate: number; nombre: string; plazo: number | null; cerrados: number; promedio: number | null; maximo: number | null; excede: boolean };

export type Reporte = {
  resumen: { total: number; enCurso: number; terminados: number; atrasados: number; riesgo: number };
  porGate: number[];
  tiempos: TiempoGate[];
  retrasos: ExpedienteReporte[];
  total: { terminados: number; promedio: number | null; minimo: number | null; maximo: number | null; meta: number; excedeMeta: boolean };
};

const redondear = (valor: number) => Math.round(valor * 10) / 10;
const promedioDe = (valores: number[]) => valores.length ? redondear(valores.reduce((suma, valor) => suma + valor, 0) / valores.length) : null;

export function calcularReporte(items: ExpedienteReporte[], plazos: Record<string, number>, inhabiles: Inhabiles): Reporte {
  const dias = Array.from(inhabiles);
  const enCurso = items.filter((item) => !item.terminado);
  const porGate = ETAPAS.map((_, index) => enCurso.filter((item) => item.gate === index + 1).length);
  const tiempos: TiempoGate[] = ETAPAS.map((etapa, index) => {
    const valores = items.flatMap((item) => item.gatesCerrados.filter((cerrado) => cerrado.gate === index + 1)
      .map((cerrado) => diasHabilesTranscurridos(cerrado.inicio, cerrado.cierre, dias)));
    const promedio = promedioDe(valores);
    const plazo = plazos[etapa.code] ?? null;
    return {
      gate: index + 1,
      nombre: nombreGate(index + 1),
      plazo,
      cerrados: valores.length,
      promedio,
      maximo: valores.length ? Math.max(...valores) : null,
      excede: promedio !== null && plazo !== null && promedio > plazo,
    };
  });
  const retrasos = enCurso.filter((item) => item.estatus === "atrasado")
    .sort((a, b) => b.atraso - a.atraso || a.folio.localeCompare(b.folio));
  const totales = items.filter((item) => item.terminado).map((item) => diasHabilesTranscurridos(item.alta, item.terminado as string, dias));
  const promedioTotal = promedioDe(totales);
  return {
    resumen: {
      total: items.length,
      enCurso: enCurso.length,
      terminados: items.length - enCurso.length,
      atrasados: enCurso.filter((item) => item.estatus === "atrasado").length,
      riesgo: enCurso.filter((item) => item.estatus === "riesgo").length,
    },
    porGate,
    tiempos,
    retrasos,
    total: {
      terminados: totales.length,
      promedio: promedioTotal,
      minimo: totales.length ? Math.min(...totales) : null,
      maximo: totales.length ? Math.max(...totales) : null,
      meta: META_DIAS_HABILES,
      excedeMeta: promedioTotal !== null && promedioTotal > META_DIAS_HABILES,
    },
  };
}

// Defensa contra inyección de fórmulas en Excel: se antepone ' y después se escapa para CSV.
export function celdaCsv(valor: string | number | null | undefined): string {
  let texto = valor === null || valor === undefined ? "" : String(valor);
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[",\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

export const COLUMNAS_CSV = ["Folio", "Cliente", "MT/BT", "Responsable", "Fecha de alta", "Gate actual", "Días en el Gate actual", "Plazo del Gate", "Semáforo", "Días de atraso", "Fecha de término"] as const;

// Sin correo, teléfono, RFC, documentos ni mensajes: solo los datos del listado.
export function construirCsv(items: ExpedienteReporte[], idioma: Idioma = "es"): string {
  const r = diccionarios[idioma].reportes;
  const columnas = [r.csvFolio, r.csvCliente, r.csvTension, r.csvResponsable, r.csvAlta, r.csvGate, r.csvDiasGate, r.csvPlazoGate, r.csvSemaforo, r.csvAtraso, r.csvTermino];
  const semaforo: Record<Estatus, string> = { atrasado: diccionarios[idioma].semaforo.atrasado, riesgo: diccionarios[idioma].semaforo.conRiesgo, entiempo: diccionarios[idioma].semaforo.enTiempo };
  const filas = items.map((item) => [
    item.folio,
    item.cliente,
    tensionTexto(item.tension, idioma),
    item.responsable ?? "",
    formatoFecha(item.alta),
    gateTexto(nombreGate(item.gate), idioma),
    item.terminado ? "" : item.dia,
    item.terminado ? "" : item.plazo,
    item.terminado ? r.csvTerminado : semaforo[item.estatus],
    item.terminado ? "" : item.atraso,
    item.terminado ? formatoFecha(item.terminado) : "",
  ]);
  return `\uFEFF${[columnas, ...filas].map((fila) => fila.map(celdaCsv).join(",")).join("\r\n")}\r\n`;
}

export function nombreArchivoCsv(hoy: Date): string {
  return `reporte-conecta-agil-${fechaClaveHermosi(hoy)}.csv`;
}
