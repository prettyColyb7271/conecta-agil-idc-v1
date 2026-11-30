import "server-only";

import crypto from "node:crypto";
import { auditEvent, withTransaction } from "@/lib/auth";
import { getExpediente, listExpedientes, type ScopeUser, ValidationError } from "@/lib/data/expedientes";
import { getDatabase } from "@/lib/db/sqlite";
import { sendEmail } from "@/lib/email";
import { formatoTiempoEspera } from "@/lib/fechas";

export class MensajeRateLimitError extends Error {
  constructor() {
    super("Espera un momento antes de enviar otro mensaje");
  }
}

export type Mensaje = {
  id: string;
  expediente_id: string;
  autor_id: string;
  autor_rol: "cliente" | "coordinador_idc";
  autor_nombre: string;
  cuerpo: string;
  created_at: string;
  otro_leyo: boolean;
};

function visible(user: ScopeUser, expedienteId: string) {
  const expediente = getExpediente(user, expedienteId);
  if (!expediente) throw new Error("NOT_FOUND");
  return expediente;
}

function limpiarCuerpo(value: unknown): string {
  if (typeof value !== "string") throw new ValidationError("El mensaje debe ser texto.");
  const cuerpo = value.replace(/\r\n?/g, "\n").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, "").trim();
  if (!cuerpo) throw new ValidationError("Escribe un mensaje.");
  if ([...cuerpo].length > 2000) throw new ValidationError("Máximo 2000 caracteres");
  return cuerpo;
}

type MensajeRow = Omit<Mensaje, "otro_leyo"> & { otro_leyo: number };

export function listMensajes(user: ScopeUser, expedienteId: string, desde?: string): Mensaje[] {
  visible(user, expedienteId);
  if (desde !== undefined && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(desde) || !Number.isFinite(Date.parse(desde)) || new Date(desde).toISOString() !== desde)) {
    throw new ValidationError("La fecha de consulta no es válida.");
  }
  const rows = getDatabase().prepare(`
    SELECT m.id, m.expediente_id, m.autor_id, m.autor_rol, u.display_name AS autor_nombre,
      m.cuerpo, m.created_at,
      CASE WHEN m.autor_rol = 'cliente' THEN m.leido_idc_at IS NOT NULL ELSE m.leido_cliente_at IS NOT NULL END AS otro_leyo
    FROM expediente_mensajes m JOIN users u ON u.id = m.autor_id
    WHERE m.expediente_id = ? AND (? IS NULL OR m.created_at > ?)
    ORDER BY m.created_at, m.id
  `).all(expedienteId, desde ?? null, desde ?? null) as MensajeRow[];
  return rows.map((row) => ({ ...row, otro_leyo: row.otro_leyo === 1 }));
}

export function listarMensajesLeidos(user: ScopeUser, expedienteId: string): string[] {
  visible(user, expedienteId);
  if (user.role !== "cliente" && user.role !== "coordinador_idc") throw new Error("FORBIDDEN");
  const campo = user.role === "cliente" ? "leido_idc_at" : "leido_cliente_at";
  const rows = getDatabase().prepare(`SELECT id FROM expediente_mensajes WHERE expediente_id = ? AND autor_rol = ? AND ${campo} IS NOT NULL`)
    .all(expedienteId, user.role) as Array<{ id: string }>;
  return rows.map((row) => row.id);
}

export async function createMensaje(user: ScopeUser, expedienteId: string, value: unknown, origin: string): Promise<Mensaje> {
  const expediente = visible(user, expedienteId);
  const cuerpo = limpiarCuerpo(value);
  if (user.role !== "cliente" && user.role !== "coordinador_idc") throw new Error("FORBIDDEN");
  const database = getDatabase();
  const id = crypto.randomUUID();
  let correo: { email: string; texto: string; enlace: string } | null = null;
  withTransaction(() => {
    const now = new Date();
    const cutoff = new Date(now.getTime() - 60_000).toISOString();
    const count = database.prepare("SELECT COUNT(*) AS count FROM expediente_mensajes WHERE autor_id = ? AND created_at >= ?").get(user.id, cutoff);
    if (Number(count?.count) >= 20) throw new MensajeRateLimitError();
    const last = database.prepare("SELECT MAX(created_at) AS created_at FROM expediente_mensajes WHERE expediente_id = ?").get(expedienteId);
    const previous = typeof last?.created_at === "string" ? Date.parse(last.created_at) : 0;
    const createdAt = new Date(Math.max(now.getTime(), previous + 1)).toISOString();
    database.prepare(`
      INSERT INTO expediente_mensajes (id, expediente_id, autor_id, autor_rol, cuerpo, created_at, leido_cliente_at, leido_idc_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, expedienteId, user.id, user.role, cuerpo, createdAt,
      user.role === "cliente" ? createdAt : null, user.role === "coordinador_idc" ? createdAt : null);
    auditEvent({ actorId: user.id, actorRole: user.role, eventType: "mensaje_enviado", entityType: "mensaje", entityId: id, expedienteId, metadata: { longitud: [...cuerpo].length } });
    const destinatarioId = user.role === "cliente" ? expediente.gestor_id : expediente.cliente_id;
    if (destinatarioId) {
      const destinatario = database.prepare("SELECT email FROM users WHERE id = ? AND status = 'activo'").get(destinatarioId);
      if (destinatario && typeof destinatario.email === "string") {
        const texto = `Tienes un mensaje nuevo en tu expediente ${expediente.folio}`;
        const ultimoAviso = database.prepare(`
          SELECT 1 FROM notifications WHERE user_id = ? AND expediente_id = ? AND type = 'mensaje' AND created_at >= ? LIMIT 1
        `).get(destinatarioId, expedienteId, new Date(now.getTime() - 30 * 60_000).toISOString());
        database.prepare("INSERT INTO notifications (id, user_id, expediente_id, type, priority, title, body, created_at) VALUES (?, ?, ?, 'mensaje', 'normal', 'Mensaje nuevo', ?, ?)")
          .run(crypto.randomUUID(), destinatarioId, expedienteId, texto, now.toISOString());
        if (!ultimoAviso) {
          const ruta = user.role === "cliente" ? `/gestor?expediente=${encodeURIComponent(expedienteId)}` : `/portal/mensajes?expediente=${encodeURIComponent(expedienteId)}`;
          correo = { email: destinatario.email, texto, enlace: new URL(ruta, origin).toString() };
        }
      }
    }
  }, "immediate");
  const mensaje = listMensajes(user, expedienteId).find((item) => item.id === id);
  if (!mensaje) throw new Error("No fue posible recuperar el mensaje guardado.");
  if (correo) {
    const aviso: { email: string; texto: string; enlace: string } = correo;
    try {
      await sendEmail({ to: aviso.email, subject: "Mensaje nuevo", text: `${aviso.texto}\n\n${aviso.enlace}` });
    } catch {
      console.error("No fue posible enviar el aviso de mensaje por correo.");
    }
  }
  return mensaje;
}

export function marcarLeidos(user: ScopeUser, expedienteId: string): void {
  visible(user, expedienteId);
  const now = new Date().toISOString();
  if (user.role === "cliente") {
    getDatabase().prepare("UPDATE expediente_mensajes SET leido_cliente_at = ? WHERE expediente_id = ? AND autor_rol = 'coordinador_idc' AND leido_cliente_at IS NULL").run(now, expedienteId);
  } else if (user.role === "coordinador_idc") {
    getDatabase().prepare("UPDATE expediente_mensajes SET leido_idc_at = ? WHERE expediente_id = ? AND autor_rol = 'cliente' AND leido_idc_at IS NULL").run(now, expedienteId);
  } else {
    throw new Error("FORBIDDEN");
  }
}

export function listarConversaciones(user: ScopeUser, filtro?: "mios" | "todos", q = "") {
  if (user.role !== "coordinador_idc") throw new Error("FORBIDDEN");
  const consulta = q.trim();
  const filtroSql = filtro === "mios"
    ? "e.gestor_id = ?"
    : filtro === "todos" && consulta
      ? "1 = 1"
      : "EXISTS (SELECT 1 FROM expediente_mensajes m WHERE m.expediente_id = e.id)";
  const busquedaSql = consulta
    ? "AND (cu.display_name LIKE ? ESCAPE '!' OR e.folio LIKE ? ESCAPE '!')"
    : "";
  const comodinesEscapados = consulta.replace(/[!%_]/g, "!$&");
  const parametros: Array<string> = [];
  if (filtro === "mios") parametros.push(user.id);
  if (consulta) parametros.push(`%${comodinesEscapados}%`, `%${comodinesEscapados}%`);
  const rows = getDatabase().prepare(`
    SELECT e.id, e.folio, cu.display_name AS cliente, e.gestor_id,
      (SELECT m.created_at FROM expediente_mensajes m WHERE m.expediente_id = e.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS ultimo_at,
      (SELECT m.autor_rol FROM expediente_mensajes m WHERE m.expediente_id = e.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS ultimo_rol,
      (SELECT COUNT(*) FROM expediente_mensajes m WHERE m.expediente_id = e.id AND m.autor_rol = 'cliente' AND m.leido_idc_at IS NULL) AS no_leidos,
      (SELECT MIN(m.created_at) FROM expediente_mensajes m WHERE m.expediente_id = e.id AND m.autor_rol = 'cliente'
        AND m.created_at > COALESCE((SELECT MAX(r.created_at) FROM expediente_mensajes r WHERE r.expediente_id = e.id AND r.autor_rol = 'coordinador_idc'), '')) AS espera_desde
    FROM expedientes e JOIN users cu ON cu.id = e.cliente_id
    WHERE ${filtroSql} ${busquedaSql}
    ORDER BY espera_desde IS NULL, espera_desde, ultimo_at DESC, e.folio
  `).all(...parametros) as Array<{
    id: string;
    folio: string;
    cliente: string;
    gestor_id: string | null;
    ultimo_at: string | null;
    ultimo_rol: "cliente" | "coordinador_idc" | null;
    no_leidos: number;
    espera_desde: string | null;
  }>;
  const ahora = Date.now();
  return rows.map(({ gestor_id, ...row }) => ({
    ...row,
    asignado_a_mi: gestor_id === user.id,
    espera: row.espera_desde ? formatoTiempoEspera(row.espera_desde, ahora) : null,
  }));
}

export function contarNoLeidos(user: ScopeUser): Array<{ expedienteId: string; noLeidos: number }> {
  const expedientes = listExpedientes(user);
  if (user.role !== "cliente" && user.role !== "coordinador_idc") throw new Error("FORBIDDEN");
  const query = getDatabase().prepare(user.role === "cliente"
    ? "SELECT COUNT(*) AS count FROM expediente_mensajes WHERE expediente_id = ? AND autor_rol = 'coordinador_idc' AND leido_cliente_at IS NULL"
    : "SELECT COUNT(*) AS count FROM expediente_mensajes WHERE expediente_id = ? AND autor_rol = 'cliente' AND leido_idc_at IS NULL");
  return expedientes.map((expediente) => ({ expedienteId: expediente.id, noLeidos: Number(query.get(expediente.id)?.count) }));
}
