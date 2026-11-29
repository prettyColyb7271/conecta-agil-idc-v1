"use client";

export type RolChat = "cliente" | "coordinador_idc";
export type MensajeDemo = {
  id: string;
  autor_rol: RolChat;
  autor_nombre: string;
  cuerpo: string;
  created_at: string;
  leido_cliente: boolean;
  leido_idc: boolean;
};

const KEY = "conecta-demo-mensajes";
const ejemplo: MensajeDemo[] = [
  { id: "ejemplo-cliente", autor_rol: "cliente", autor_nombre: "Cliente de ejemplo", cuerpo: "¿Qué documento necesito para mi expediente?", created_at: "2026-11-29T16:00:00.000Z", leido_cliente: true, leido_idc: true },
  { id: "ejemplo-idc", autor_rol: "coordinador_idc", autor_nombre: "Gestor IDC de ejemplo", cuerpo: "Puedes consultar la sección Documentos. Estamos para ayudarte.", created_at: "2026-11-29T16:05:00.000Z", leido_cliente: true, leido_idc: true },
];

type Estado = { mensajes: MensajeDemo[]; disponible: boolean };
const soloEjemplo = (): Estado => ({ mensajes: ejemplo.map((mensaje) => ({ ...mensaje })), disponible: false });

function esMensaje(value: unknown): value is MensajeDemo {
  if (!value || typeof value !== "object") return false;
  const m = value as Record<string, unknown>;
  return typeof m.id === "string" && (m.autor_rol === "cliente" || m.autor_rol === "coordinador_idc") &&
    typeof m.autor_nombre === "string" && typeof m.cuerpo === "string" && typeof m.created_at === "string" &&
    Number.isFinite(Date.parse(m.created_at)) && typeof m.leido_cliente === "boolean" && typeof m.leido_idc === "boolean";
}

export function leerDemo(): Estado {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return { mensajes: ejemplo.map((mensaje) => ({ ...mensaje })), disponible: true };
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every(esMensaje) ? { mensajes: parsed, disponible: true } : soloEjemplo();
  } catch {
    return soloEjemplo();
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

export function marcarDemo(role: RolChat): Estado {
  const estado = leerDemo();
  if (!estado.disponible) return estado;
  let cambio = false;
  const mensajes = estado.mensajes.map((mensaje) => {
    if (mensaje.autor_rol === role) return mensaje;
    if (role === "cliente" && !mensaje.leido_cliente) { cambio = true; return { ...mensaje, leido_cliente: true }; }
    if (role === "coordinador_idc" && !mensaje.leido_idc) { cambio = true; return { ...mensaje, leido_idc: true }; }
    return mensaje;
  });
  return cambio ? guardarDemo(mensajes) : estado;
}

export function enviarDemo(role: RolChat, value: string): Estado {
  const cuerpo = value.replace(/\r\n?/g, "\n").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, "").trim();
  if (!cuerpo) throw new Error("Escribe un mensaje.");
  if ([...cuerpo].length > 2000) throw new Error("Máximo 2000 caracteres");
  const estado = leerDemo();
  if (!estado.disponible) return estado;
  const ahora = Date.now();
  if (estado.mensajes.filter((mensaje) => mensaje.autor_rol === role && Date.parse(mensaje.created_at) >= ahora - 60000).length >= 20) {
    throw new Error("Espera un momento antes de enviar otro mensaje");
  }
  const ultimo = estado.mensajes.reduce((max, mensaje) => Math.max(max, Date.parse(mensaje.created_at)), 0);
  return guardarDemo([...estado.mensajes, {
    id: crypto.randomUUID(), autor_rol: role, autor_nombre: role === "cliente" ? "Cliente de ejemplo" : "Gestor IDC de ejemplo",
    cuerpo, created_at: new Date(Math.max(ahora, ultimo + 1)).toISOString(),
    leido_cliente: role === "cliente", leido_idc: role === "coordinador_idc",
  }]);
}

export function contarDemo(mensajes: MensajeDemo[], role: RolChat): number {
  return mensajes.filter((mensaje) => mensaje.autor_rol !== role && !(role === "cliente" ? mensaje.leido_cliente : mensaje.leido_idc)).length;
}
