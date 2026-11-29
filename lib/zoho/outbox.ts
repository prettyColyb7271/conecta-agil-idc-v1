import "server-only";

import crypto from "node:crypto";
import { getDatabase } from "@/lib/db/sqlite";
import { getZohoTransport, isZohoCrmSyncEnabled, isZohoManagerSyncEnabled } from "@/lib/integrations/settings";
import { AVISO_VERSION } from "@/lib/privacidad";

export type ZohoSubtask = {
  code: string;
  label: string;
  status: string;
  date: string | null;
};

export type ZohoGateTask = {
  gate: number;
  label: string;
  status: string;
  openedAt: string | null;
  closedAt: string | null;
  responsible: string;
  responsibleZohoUserId?: string | null;
  subtasks: ZohoSubtask[];
};

export type ZohoSnapshot = {
  version: 1;
  eventType: string;
  folio: string;
  createdAt: string;
  responsible: string;
  tasks: ZohoGateTask[];
};

export type OutboxStatus = "pendiente" | "enviando" | "enviado" | "fallido";

export type OutboxEntry = {
  id: string;
  eventType: string;
  status: OutboxStatus;
  attempts: number;
  lastError: string | null;
  lastAttemptAt: string | null;
  createdAt: string;
  snapshot: ZohoSnapshot | null;
  retryable: boolean;
  consolidatedAt: string | null;
};

export type ZohoProjectPreview = {
  folio: string;
  responsible: string;
  tasks: ZohoGateTask[];
};

const EVENT_GATES: Record<string, number> = {
  firma_presencial: 3,
  ingreso_acuse: 4,
  cfe_incompleto: 2,
  resolucion_cfe: 5,
  contrato: 6,
  uiie: 7,
  visita_uiie: 7,
  certificado_uiie: 7,
  medidor: 8,
  interconexion: 8,
  alta_comercial: 8,
  cierre: 8,
};

const EVENT_LABELS: Record<string, string> = {
  firma_presencial: "Firma presencial",
  ingreso_acuse: "Acuse CFE",
  cfe_incompleto: "Reproceso CFE",
  resolucion_cfe: "Oficio resolutivo CFE",
  contrato: "Contrato",
  uiie: "Visita UIIE",
  visita_uiie: "Visita UIIE",
  certificado_uiie: "Certificado UIIE",
  medidor: "Medidor",
  interconexion: "Interconexión",
  alta_comercial: "Alta comercial",
  cierre: "Cierre",
};

const OUTBOX_EVENTS = new Set([
  "alta_expediente",
  "reasignacion_responsable",
  "responsable_bloqueado",
  "documento_cargado",
  "escaneo_verificado",
  "requisito_validado",
  "requisito_observado",
  "requisito_no_aplica",
  "cierre_gate",
  "cierre_expediente",
  "reapertura_gate",
  "oficio_resolutivo_registrado",
]);

function safeDate(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)?$/.test(value) || !Number.isFinite(Date.parse(value))) return null;
  return value;
}

function safeResponsible(value: unknown): string {
  return typeof value === "string" && value.length <= 120 ? value : "Sin responsable asignado";
}

function requirementStatus(status: string): string {
  if (status === "validado_idc" || status === "escaneo_verificado_idc") return "Validado";
  if (status === "observado") return "Observado";
  if (status === "no_aplica_justificado") return "No aplica";
  if (status === "escaneo_recibido") return "En revisión IDC";
  return "Pendiente";
}

function taskStatus(status: string): string {
  if (status === "cerrado") return "Cerrado";
  if (status === "abierto") return "En proceso";
  return "Pendiente";
}

function requirementGate(code: string): number {
  if (code.startsWith("U")) return 7;
  const number = Number(code.slice(1));
  return number >= 10 ? 4 : 2;
}

function buildSnapshot(expedienteId: string, eventType: string, createdAt: string): ZohoSnapshot {
  const database = getDatabase();
  const expediente = database.prepare(`
    SELECT e.folio, u.display_name, u.status AS responsible_status, z.zoho_user_id
    FROM expedientes e
    LEFT JOIN expediente_assignments ea ON ea.id = (
      SELECT current_assignment.id FROM expediente_assignments current_assignment
      WHERE current_assignment.expediente_id = e.id
        AND current_assignment.assignment_type = 'coordinador_idc'
        AND current_assignment.ends_at IS NULL
      ORDER BY current_assignment.starts_at DESC, current_assignment.rowid DESC
      LIMIT 1
    )
    LEFT JOIN users u ON u.id = ea.user_id
    LEFT JOIN zoho_user_sync z ON z.user_id = u.id AND z.status = 'sincronizado'
    WHERE e.id = ?
  `).get(expedienteId) as { folio: string; display_name: string | null; responsible_status: string | null; zoho_user_id: string | null } | undefined;
  if (!expediente) throw new Error("No se encontró el expediente para crear la notificación de Zoho.");

  const responsible = expediente.display_name
    ? `${expediente.display_name}${expediente.responsible_status === "bloqueado" ? " (bloqueado)" : ""}`
    : "Sin responsable asignado";
  const managerSyncEnabled = isZohoManagerSyncEnabled();
  const responsibleZohoUserId = managerSyncEnabled && expediente.responsible_status === "activo"
    ? expediente.zoho_user_id
    : null;
  const gates = database.prepare(`
    SELECT gate_code, status, created_at, closed_at
    FROM gates WHERE expediente_id = ? ORDER BY gate_code
  `).all(expedienteId) as Array<{ gate_code: string; status: string; created_at: string; closed_at: string | null }>;
  const requirements = database.prepare(`
    SELECT requirement_code, status, updated_at
    FROM expediente_requirements WHERE expediente_id = ?
    ORDER BY requirement_code
  `).all(expedienteId) as Array<{ requirement_code: string; status: string; updated_at: string }>;
  const events = database.prepare(`
    SELECT event_type, event_date, created_at
    FROM external_events WHERE expediente_id = ?
    ORDER BY created_at, rowid
  `).all(expedienteId) as Array<{ event_type: string; event_date: string; created_at: string }>;

  const tasks = Array.from({ length: 8 }, (_, index): ZohoGateTask => {
    const gateNumber = index + 1;
    const gate = gates.find((item) => item.gate_code === `G${index}`);
    const subtasks: ZohoSubtask[] = requirements
      .filter((item) => requirementGate(item.requirement_code) === gateNumber)
      .map((item) => ({
        code: item.requirement_code,
        label: item.requirement_code,
        status: requirementStatus(item.status),
        date: item.updated_at || null,
      }));

    for (const event of events) {
      if (EVENT_GATES[event.event_type] !== gateNumber) continue;
      subtasks.push({
        code: event.event_type,
        label: EVENT_LABELS[event.event_type] ?? "Evento externo",
        status: "Registrado",
        date: event.event_date || event.created_at || null,
      });
    }

    const task: ZohoGateTask = {
      gate: gateNumber,
      label: `Gate ${gateNumber}`,
      status: gate ? taskStatus(gate.status) : "Pendiente",
      openedAt: gate?.created_at ?? null,
      closedAt: gate?.closed_at ?? null,
      responsible,
      subtasks,
    };
    if (managerSyncEnabled) task.responsibleZohoUserId = responsibleZohoUserId;
    return task;
  });

  return { version: 1, eventType, folio: expediente.folio, createdAt, responsible, tasks };
}

export function enqueueZohoOutbox(expedienteId: string, eventType: string, createdAt = new Date().toISOString()): string {
  const id = crypto.randomUUID();
  const snapshot = buildSnapshot(expedienteId, eventType, createdAt);
  getDatabase().prepare(`
    INSERT INTO outbox (id, event_type, entity_type, entity_id, expediente_id, payload_json, status, attempts, created_at)
    VALUES (?, ?, 'expediente', ?, ?, ?, 'pendiente', 0, ?)
  `).run(id, eventType, expedienteId, expedienteId, JSON.stringify(snapshot), createdAt);
  return id;
}

export function enqueueZohoUserOutbox(
  userId: string,
  eventType: "usuario_zoho_alta" | "usuario_zoho_baja",
  createdAt = new Date().toISOString(),
): string | null {
  if (!isZohoManagerSyncEnabled() || getZohoTransport() !== "api") return null;
  const database = getDatabase();
  const id = crypto.randomUUID();
  database.prepare(`
    INSERT INTO outbox (id, event_type, entity_type, entity_id, expediente_id, payload_json, status, attempts, created_at)
    VALUES (?, ?, 'usuario', ?, NULL, ?, 'pendiente', 0, ?)
  `).run(id, eventType, userId, JSON.stringify({ version: 1, userId }), createdAt);
  database.prepare(`
    INSERT INTO zoho_user_sync (user_id, status, last_error, updated_at)
    VALUES (?, 'pendiente', NULL, ?)
    ON CONFLICT(user_id) DO UPDATE SET status = 'pendiente', last_error = NULL, updated_at = excluded.updated_at
  `).run(userId, createdAt);
  return id;
}

export function hasCurrentClientConsent(userId: string): boolean {
  const result = getDatabase().prepare(`
    SELECT EXISTS (
      SELECT 1 FROM account_requests WHERE user_id = ? AND privacy_notice_version = ?
      UNION ALL
      SELECT 1 FROM expedientes WHERE cliente_id = ? AND privacy_accepted_by = ? AND privacy_accepted_version = ?
    ) AS accepted
  `).get(userId, AVISO_VERSION, userId, userId, AVISO_VERSION) as { accepted: number };
  return result.accepted === 1;
}

export function enqueueZohoCrmOutbox(
  userId: string,
  eventType: "contacto_crm_alta" | "contacto_crm_actualizacion" | "contacto_crm_baja",
  createdAt = new Date().toISOString(),
): string | null {
  if (!isZohoCrmSyncEnabled() || getZohoTransport() !== "api") return null;
  const database = getDatabase();
  const user = database.prepare("SELECT role, status FROM users WHERE id = ?").get(userId) as
    { role: string; status: string } | undefined;
  if (!user || user.role !== "cliente") return null;
  if (eventType === "contacto_crm_baja") {
    if (user.status !== "baja") return null;
  } else if (user.status !== "activo" || !hasCurrentClientConsent(userId)) return null;
  const id = crypto.randomUUID();
  database.prepare(`
    INSERT INTO outbox (id, event_type, entity_type, entity_id, expediente_id, payload_json, status, attempts, created_at)
    VALUES (?, ?, 'usuario', ?, NULL, ?, 'pendiente', 0, ?)
  `).run(id, eventType, userId, JSON.stringify({ version: 1, userId }), createdAt);
  database.prepare(`
    INSERT INTO zoho_crm_contact_sync (user_id, status, last_error, updated_at)
    VALUES (?, 'pendiente', NULL, ?)
    ON CONFLICT(user_id) DO UPDATE SET status = 'pendiente', last_error = NULL, updated_at = excluded.updated_at
  `).run(userId, createdAt);
  return id;
}

export function enqueueZohoUserActiveExpedientes(userId: string, createdAt = new Date().toISOString()): string[] {
  if (!isZohoManagerSyncEnabled() || getZohoTransport() !== "api") return [];
  const expedientes = getDatabase().prepare(`
    SELECT e.id FROM expedientes e
    JOIN expediente_assignments ea ON ea.expediente_id = e.id
    WHERE ea.user_id = ? AND ea.assignment_type = 'coordinador_idc' AND ea.ends_at IS NULL
      AND e.status IN ('borrador', 'activo', 'observado')
    ORDER BY e.id
  `).all(userId) as Array<{ id: string }>;
  return expedientes.map(({ id }) => enqueueZohoOutbox(id, "reasignacion_responsable", createdAt));
}

function parseSnapshot(payload: string): ZohoSnapshot {
  const value = JSON.parse(payload) as Partial<ZohoSnapshot>;
  if (value.version !== 1 || typeof value.folio !== "string" || !/^IDC-(?:\d{4}|DEMO)-\d{4}$/.test(value.folio) || !Array.isArray(value.tasks) || value.tasks.length !== 8) {
    throw new Error("El snapshot de Zoho guardado en la outbox no es válido.");
  }
  const eventType = typeof value.eventType === "string" && (OUTBOX_EVENTS.has(value.eventType) || /^evidencia_[a-z_]+_registrada$/.test(value.eventType))
    ? value.eventType
    : "actualizacion_expediente";
  return {
    version: 1,
    eventType,
    folio: value.folio,
    createdAt: safeDate(value.createdAt) ?? "",
    responsible: safeResponsible(value.responsible),
    tasks: value.tasks.map((task, index) => {
      if (!Array.isArray(task.subtasks)) throw new Error("El snapshot de Zoho contiene subtareas inválidas.");
      const taskState = ["Pendiente", "En proceso", "Cerrado"].includes(task.status) ? task.status : "Pendiente";
      return {
        gate: index + 1,
        label: `Gate ${index + 1}`,
        status: taskState,
        openedAt: safeDate(task.openedAt),
        closedAt: safeDate(task.closedAt),
        responsible: safeResponsible(task.responsible),
        subtasks: task.subtasks.map((subtask) => ({
          code: typeof subtask.code === "string" && (/^[RU]\d{2}$/.test(subtask.code) || subtask.code in EVENT_LABELS) ? subtask.code : "evento",
          label: typeof subtask.code === "string" && /^[RU]\d{2}$/.test(subtask.code)
            ? subtask.code
            : typeof subtask.code === "string" ? EVENT_LABELS[subtask.code] ?? "Evento externo" : "Evento externo",
          status: ["Pendiente", "Validado", "Observado", "No aplica", "En revisión IDC", "Registrado"].includes(subtask.status) ? subtask.status : "Pendiente",
          date: safeDate(subtask.date),
        })).slice(0, 100),
      };
    }),
  };
}

type OutboxEntryWithTarget = OutboxEntry & { consolidatedTargetId: string | null };

function consolidationTarget(value: string | null): string | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as { consolidadoEn?: unknown };
    return typeof parsed.consolidadoEn === "string" ? parsed.consolidadoEn : null;
  } catch {
    return null;
  }
}

function canRetry(status: OutboxStatus, createdAt: string, lastAttemptAt: string | null, now: number): boolean {
  if (status === "fallido") return true;
  if (status === "pendiente") return Number.isFinite(Date.parse(createdAt)) && now - Date.parse(createdAt) > 60_000;
  return status === "enviando" && lastAttemptAt !== null &&
    Number.isFinite(Date.parse(lastAttemptAt)) && now - Date.parse(lastAttemptAt) > 120_000;
}

function readEntries(): OutboxEntryWithTarget[] {
  const rows = getDatabase().prepare(`
    SELECT id, event_type, status, attempts, last_error, last_attempt_at, created_at, payload_json, zoho_id
    FROM outbox WHERE entity_type = 'expediente' ORDER BY created_at DESC, rowid DESC LIMIT 200
  `).all() as Array<{
    id: string; event_type: string; status: OutboxStatus; attempts: number;
    last_error: string | null; last_attempt_at: string | null;
    created_at: string; payload_json: string; zoho_id: string | null;
  }>;
  const now = Date.now();
  return rows.map((row) => {
    let snapshot: ZohoSnapshot | null;
    try {
      snapshot = parseSnapshot(row.payload_json);
    } catch {
      snapshot = null;
    }
    return {
      id: row.id,
      eventType: snapshot ? row.event_type : "registro_ilegible",
      status: row.status,
      attempts: row.attempts,
      lastError: snapshot ? row.last_error : null,
      lastAttemptAt: row.last_attempt_at,
      createdAt: row.created_at,
      snapshot,
      retryable: snapshot ? canRetry(row.status, row.created_at, row.last_attempt_at, now) : false,
      consolidatedAt: null,
      consolidatedTargetId: consolidationTarget(row.zoho_id),
    };
  });
}

export function getZohoDashboard() {
  const entries = readEntries();
  const publicEntries: OutboxEntry[] = entries.map(({ consolidatedTargetId, ...entry }) => ({
    ...entry,
    consolidatedAt: consolidatedTargetId ? entry.lastAttemptAt : null,
  }));
  const projectsByFolio = new Map<string, ZohoProjectPreview>();
  for (const entry of publicEntries) {
    const snapshot = entry.snapshot;
    if (snapshot && !projectsByFolio.has(snapshot.folio)) {
      projectsByFolio.set(snapshot.folio, {
        folio: snapshot.folio,
        responsible: snapshot.responsible,
        tasks: snapshot.tasks,
      });
    }
  }
  const transport = getZohoTransport();
  return { transport, entries: publicEntries, projects: [...projectsByFolio.values()] };
}
