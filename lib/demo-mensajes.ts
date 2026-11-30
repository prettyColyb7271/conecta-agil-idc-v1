"use client";

export type RolChat = "cliente" | "coordinador_idc";
export type MensajeDemo = {
  id: string;
  expediente_id?: string;
  autor_rol: RolChat;
  autor_nombre: string;
  cuerpo: string;
  created_at: string;
  leido_cliente: boolean;
  leido_idc: boolean;
};

const KEY = "conecta-demo-mensajes";
export const DEMO_CONVERSACIONES = [
  { id: "exp-demo", folio: "IDC-FICTICIO-0001", cliente: "Empresa Solar Ficticia", gestor: "Gestor IDC de ejemplo", asignado_a_mi: true },
  { id: "exp-demo-2", folio: "IDC-FICTICIO-0004", cliente: "Agroindustrias del Valle (ficticio)", gestor: "Gestor IDC de ejemplo", asignado_a_mi: true },
  { id: "exp-demo-3", folio: "IDC-FICTICIO-0007", cliente: "Hotel Playa Demo", gestor: "Gestor IDC de ejemplo", asignado_a_mi: false },
] as const;
const ejemplo: MensajeDemo[] = [
  { id: "ejemplo-cliente", expediente_id: "exp-demo", autor_rol: "cliente", autor_nombre: "Cliente de ejemplo", cuerpo: "¿Qué documento necesito para mi expediente?", created_at: "2026-11-29T16:00:00.000Z", leido_cliente: true, leido_idc: true },
  { id: "ejemplo-idc", expediente_id: "exp-demo", autor_rol: "coordinador_idc", autor_nombre: "Gestor IDC de ejemplo", cuerpo: "Puedes consultar la sección Documentos. Estamos para ayudarte.", created_at: "2026-11-29T16:05:00.000Z", leido_cliente: true, leido_idc: true },
  { id: "ejemplo-cliente-2", expediente_id: "exp-demo-2", autor_rol: "cliente", autor_nombre: "Cliente de ejemplo", cuerpo: "¿Cuándo puedo consultar el avance del trámite?", created_at: "2026-11-29T17:10:00.000Z", leido_cliente: true, leido_idc: false },
  { id: "ejemplo-cliente-3", expediente_id: "exp-demo-3", autor_rol: "cliente", autor_nombre: "Cliente de ejemplo", cuerpo: "¿Qué es la UVIE?", created_at: "2026-11-28T17:05:00.000Z", leido_cliente: true, leido_idc: true },
  { id: "ejemplo-idc-3", expediente_id: "exp-demo-3", autor_rol: "coordinador_idc", autor_nombre: "Gestor IDC de ejemplo", cuerpo: "Es la unidad que verifica la instalación eléctrica.", created_at: "2026-11-28T17:20:00.000Z", leido_cliente: true, leido_idc: true },
];

type Estado = { mensajes: MensajeDemo[]; disponible: boolean };
const soloEjemplo = (expedienteId?: string): Estado => ({
  mensajes: ejemplo.filter((mensaje) => !expedienteId || mensaje.expediente_id === expedienteId).map((mensaje) => ({ ...mensaje })),
  disponible: false,
});

function esMensaje(value: unknown): value is MensajeDemo {
  if (!value || typeof value !== "object") return false;
  const m = value as Record<string, unknown>;
  return typeof m.id === "string" && (m.autor_rol === "cliente" || m.autor_rol === "coordinador_idc") &&
    typeof m.autor_nombre === "string" && typeof m.cuerpo === "string" && typeof m.created_at === "string" &&
    Number.isFinite(Date.parse(m.created_at)) && typeof m.leido_cliente === "boolean" && typeof m.leido_idc === "boolean" &&
    (m.expediente_id === undefined || typeof m.expediente_id === "string");
}

function combinarEjemplo(guardados: MensajeDemo[]) {
  const porExpediente = new Map<string, MensajeDemo[]>();
  for (const mensaje of guardados) {
    const expedienteId = mensaje.expediente_id ?? "exp-demo";
    const conversacion = porExpediente.get(expedienteId) ?? [];
    conversacion.push({ ...mensaje, expediente_id: expedienteId });
    porExpediente.set(expedienteId, conversacion);
  }
  return DEMO_CONVERSACIONES.flatMap(({ id }) =>
    porExpediente.get(id) ?? ejemplo.filter((mensaje) => mensaje.expediente_id === id).map((mensaje) => ({ ...mensaje })));
}

export function leerDemo(expedienteId?: string): Estado {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) {
      const mensajes = ejemplo.map((mensaje) => ({ ...mensaje }));
      return { mensajes: expedienteId ? mensajes.filter((mensaje) => mensaje.expediente_id === expedienteId) : mensajes, disponible: true };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || !parsed.every(esMensaje)) return soloEjemplo(expedienteId);
    const mensajes = combinarEjemplo(parsed);
    return { mensajes: expedienteId ? mensajes.filter((mensaje) => mensaje.expediente_id === expedienteId) : mensajes, disponible: true };
  } catch {
    return soloEjemplo(expedienteId);
  }
}

function guardarDemo(mensajes: MensajeDemo[]): Estado {
  try {
    localStorage.setItem(KEY, JSON.stringify(mensajes));
    window.dispatchEvent(new Event("conecta-mensajes-actualizados"));
    return { mensajes, disponible: true };
  } catch {
    return soloEjemplo();
  }
}

export function marcarDemo(role: RolChat, expedienteId = "exp-demo"): Estado {
  const estado = leerDemo();
  if (!estado.disponible) return soloEjemplo(expedienteId);
  let cambio = false;
  const mensajes = estado.mensajes.map((mensaje) => {
    if ((mensaje.expediente_id ?? "exp-demo") !== expedienteId) return mensaje;
    if (mensaje.autor_rol === role) return mensaje;
    if (role === "cliente" && !mensaje.leido_cliente) { cambio = true; return { ...mensaje, leido_cliente: true }; }
    if (role === "coordinador_idc" && !mensaje.leido_idc) { cambio = true; return { ...mensaje, leido_idc: true }; }
    return mensaje;
  });
  const actualizado = cambio ? guardarDemo(mensajes) : estado;
  return { ...actualizado, mensajes: actualizado.mensajes.filter((mensaje) => (mensaje.expediente_id ?? "exp-demo") === expedienteId) };
}

export function enviarDemo(role: RolChat, value: string, expedienteId = "exp-demo"): Estado {
  const cuerpo = value.replace(/\r\n?/g, "\n").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, "").trim();
  if (!cuerpo) throw new Error("Escribe un mensaje.");
  if ([...cuerpo].length > 2000) throw new Error("Máximo 2000 caracteres");
  const estado = leerDemo();
  if (!estado.disponible) return soloEjemplo(expedienteId);
  const ahora = Date.now();
  if (estado.mensajes.filter((mensaje) => (mensaje.expediente_id ?? "exp-demo") === expedienteId &&
    mensaje.autor_rol === role && Date.parse(mensaje.created_at) >= ahora - 60000).length >= 20) {
    throw new Error("Espera un momento antes de enviar otro mensaje");
  }
  const ultimo = estado.mensajes.filter((mensaje) => (mensaje.expediente_id ?? "exp-demo") === expedienteId)
    .reduce((max, mensaje) => Math.max(max, Date.parse(mensaje.created_at)), 0);
  const actualizado = guardarDemo([...estado.mensajes, {
    id: crypto.randomUUID(), expediente_id: expedienteId, autor_rol: role, autor_nombre: role === "cliente" ? "Cliente de ejemplo" : "Gestor IDC de ejemplo",
    cuerpo, created_at: new Date(Math.max(ahora, ultimo + 1)).toISOString(),
    leido_cliente: role === "cliente", leido_idc: role === "coordinador_idc",
  }]);
  return { ...actualizado, mensajes: actualizado.mensajes.filter((mensaje) => (mensaje.expediente_id ?? "exp-demo") === expedienteId) };
}

export function contarDemo(mensajes: MensajeDemo[], role: RolChat): number {
  return mensajes.filter((mensaje) => mensaje.autor_rol !== role && !(role === "cliente" ? mensaje.leido_cliente : mensaje.leido_idc)).length;
}

export function contarDemoPorExpediente(mensajes: MensajeDemo[], role: RolChat): Record<string, number> {
  return mensajes.reduce<Record<string, number>>((totales, mensaje) => {
    if (mensaje.autor_rol === role || (role === "cliente" ? mensaje.leido_cliente : mensaje.leido_idc)) return totales;
    const id = mensaje.expediente_id ?? "exp-demo";
    if (role === "cliente" && id !== "exp-demo") return totales;
    totales[id] = (totales[id] ?? 0) + 1;
    return totales;
  }, {});
}
