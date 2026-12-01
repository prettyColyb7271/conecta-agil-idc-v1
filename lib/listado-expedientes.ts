import type { Estatus } from "@/data/mock";
import type { ExpedienteView } from "@/lib/data/expedientes";
import { ETAPAS } from "@/lib/etapas";
import { plazoGate, type Inhabiles } from "@/lib/plazos";
import { gateActual, semaforoExpediente } from "@/lib/semaforo";

export const POR_PAGINA = 25;

export type FilaExpediente = {
  id: string;
  folio: string;
  clienteId: string;
  cliente: string;
  gate: number;
  dia: number | null;
  plazo: number | null;
  estatus: Estatus;
  responsableId: string | null;
  responsable: string | null;
  tension: "MT" | "BT";
  actualizado: string;
};

export type Filtros = {
  gate: number | null;
  semaforo: Estatus | null;
  responsable: string;
  tension: "MT" | "BT" | null;
  q: string;
  pagina: number;
};

type Parametros = Record<string, string | string[] | undefined>;

const ORDEN_ESTATUS: Record<Estatus, number> = { atrasado: 0, riesgo: 1, entiempo: 2 };

function primero(valor: string | string[] | undefined): string {
  return (Array.isArray(valor) ? valor[0] : valor) ?? "";
}

export function nombreGate(gate: number): string {
  return `Gate ${gate} · ${ETAPAS[gate - 1]?.nombre ?? ""}`.trim();
}

// Reutiliza el semáforo y los plazos de B3; no recalcula nada por su cuenta.
export function filaDesdeExpediente(expediente: ExpedienteView, hoy: Date, inhabiles: Inhabiles): FilaExpediente {
  const gate = gateActual(expediente.gates);
  const actual = expediente.gates.find((item) => item.gate_code === ETAPAS[gate - 1]?.code);
  let dia: number | null = null;
  let plazo: number | null = null;
  if (actual?.status === "abierto") {
    const datos = plazoGate(actual, hoy, inhabiles);
    if (actual.inicio_at && datos.dias >= 1) {
      dia = datos.transcurridos;
      plazo = datos.dias;
    }
  }
  return {
    id: expediente.id,
    folio: expediente.folio,
    clienteId: expediente.cliente_id,
    cliente: expediente.cliente_nombre,
    gate,
    dia,
    plazo,
    estatus: semaforoExpediente(expediente.gates, expediente.requirements, hoy, inhabiles).estatus,
    responsableId: expediente.gestor_id,
    responsable: expediente.gestor_nombre,
    tension: expediente.nivel_tension,
    actualizado: expediente.updated_at,
  };
}

export function leerFiltros(parametros: Parametros): Filtros {
  const gate = Number(primero(parametros.gate));
  const semaforo = primero(parametros.semaforo);
  const tension = primero(parametros.tension);
  const pagina = Number(primero(parametros.pagina));
  return {
    gate: Number.isInteger(gate) && gate >= 1 && gate <= ETAPAS.length ? gate : null,
    semaforo: semaforo === "atrasado" || semaforo === "riesgo" || semaforo === "entiempo" ? semaforo : null,
    responsable: primero(parametros.responsable).slice(0, 64),
    tension: tension === "MT" || tension === "BT" ? tension : null,
    q: primero(parametros.q).trim().slice(0, 80),
    pagina: Number.isInteger(pagina) && pagina >= 1 ? pagina : 1,
  };
}

export function hayFiltros(filtros: Filtros): boolean {
  return filtros.gate !== null || filtros.semaforo !== null || filtros.responsable !== "" || filtros.tension !== null || filtros.q !== "";
}

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function coincideTexto(fila: Pick<FilaExpediente, "folio" | "cliente">, q: string): boolean {
  const buscado = normalizar(q);
  return normalizar(fila.folio).includes(buscado) || normalizar(fila.cliente).includes(buscado);
}

export function filtrarFilas(filas: FilaExpediente[], filtros: Filtros, usuarioId: string | null): FilaExpediente[] {
  return filas.filter((fila) => {
    if (filtros.gate !== null && fila.gate !== filtros.gate) return false;
    if (filtros.semaforo && fila.estatus !== filtros.semaforo) return false;
    if (filtros.tension && fila.tension !== filtros.tension) return false;
    if (filtros.responsable === "mis" && (!usuarioId || fila.responsableId !== usuarioId)) return false;
    if (filtros.responsable && filtros.responsable !== "mis" && fila.responsableId !== filtros.responsable) return false;
    if (filtros.q && !coincideTexto(fila, filtros.q)) return false;
    return true;
  });
}

// Atrasados primero, luego con riesgo; dentro de cada grupo, el que más días lleva en su Gate.
export function ordenarFilas(filas: FilaExpediente[]): FilaExpediente[] {
  return [...filas].sort((a, b) =>
    ORDEN_ESTATUS[a.estatus] - ORDEN_ESTATUS[b.estatus]
    || (b.dia ?? -1) - (a.dia ?? -1)
    || a.folio.localeCompare(b.folio));
}

export function contadores(filas: FilaExpediente[]) {
  return {
    total: filas.length,
    atrasados: filas.filter((fila) => fila.estatus === "atrasado").length,
    riesgo: filas.filter((fila) => fila.estatus === "riesgo").length,
  };
}

export function paginar<T>(items: T[], pagina: number): { items: T[]; pagina: number; paginas: number } {
  const paginas = Math.max(1, Math.ceil(items.length / POR_PAGINA));
  const actual = Math.min(Math.max(1, pagina), paginas);
  return { items: items.slice((actual - 1) * POR_PAGINA, actual * POR_PAGINA), pagina: actual, paginas };
}

export function responsablesDe(filas: FilaExpediente[]): Array<{ id: string; nombre: string }> {
  const mapa = new Map<string, string>();
  for (const fila of filas) if (fila.responsableId && fila.responsable) mapa.set(fila.responsableId, fila.responsable);
  return [...mapa.entries()].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export type FilaCliente = { clienteId: string; nombre: string; expedientes: Array<{ id: string; folio: string }>; peor: Estatus };

// Sin correo ni teléfono: esos datos solo se revelan con registro en la revisión del expediente.
export function agruparClientes(filas: FilaExpediente[], q = ""): FilaCliente[] {
  const mapa = new Map<string, FilaCliente>();
  for (const fila of filas) {
    const actual = mapa.get(fila.clienteId);
    if (!actual) {
      mapa.set(fila.clienteId, { clienteId: fila.clienteId, nombre: fila.cliente, expedientes: [{ id: fila.id, folio: fila.folio }], peor: fila.estatus });
    } else {
      actual.expedientes.push({ id: fila.id, folio: fila.folio });
      if (ORDEN_ESTATUS[fila.estatus] < ORDEN_ESTATUS[actual.peor]) actual.peor = fila.estatus;
    }
  }
  const buscado = normalizar(q.trim());
  return [...mapa.values()]
    .filter((cliente) => !buscado || normalizar(cliente.nombre).includes(buscado))
    .map((cliente) => ({ ...cliente, expedientes: cliente.expedientes.sort((a, b) => a.folio.localeCompare(b.folio)) }))
    .sort((a, b) => ORDEN_ESTATUS[a.peor] - ORDEN_ESTATUS[b.peor] || a.nombre.localeCompare(b.nombre));
}

export type ResultadoBusqueda = { id: string; folio: string; cliente_nombre: string; gate: string };

export function buscarEnFilas(filas: FilaExpediente[], q: string, limite = 8): ResultadoBusqueda[] {
  const texto = q.trim().slice(0, 80);
  if (texto.length < 2) return [];
  return filas
    .filter((fila) => coincideTexto(fila, texto))
    .sort((a, b) => a.folio.localeCompare(b.folio))
    .slice(0, limite)
    .map((fila) => ({ id: fila.id, folio: fila.folio, cliente_nombre: fila.cliente, gate: nombreGate(fila.gate) }));
}

export function escaparLike(texto: string): string {
  return texto.replace(/[\\%_]/g, "\\$&");
}

export function urlListado(filtros: Partial<Filtros>, pagina?: number): string {
  const parametros = new URLSearchParams();
  if (filtros.gate) parametros.set("gate", String(filtros.gate));
  if (filtros.semaforo) parametros.set("semaforo", filtros.semaforo);
  if (filtros.responsable) parametros.set("responsable", filtros.responsable);
  if (filtros.tension) parametros.set("tension", filtros.tension);
  if (filtros.q) parametros.set("q", filtros.q);
  if (pagina && pagina > 1) parametros.set("pagina", String(pagina));
  const texto = parametros.toString();
  return texto ? `/gestor/expedientes?${texto}` : "/gestor/expedientes";
}
