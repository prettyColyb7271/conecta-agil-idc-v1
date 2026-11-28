import { maskEmail, truncateIp } from "@/lib/audit-privacy";

export const AUDIT_EVENT_LABELS: Record<string, string> = {
  aceptacion_aviso_privacidad: "Aviso de privacidad aceptado",
  alta_expediente: "Alta de expediente",
  alta_admin_respaldo: "Administrador de respaldo creado",
  alta_cliente_admin: "Cliente creado por administración",
  alta_gestor_idc: "Gestor IDC creado",
  aprobacion: "Solicitud aprobada",
  asignacion_responsable_idc: "Responsable IDC asignado",
  bloqueo: "Cuenta bloqueada",
  cambio_contrasena: "Contraseña actualizada",
  captura_datos: "Datos del expediente actualizados",
  cierre_expediente: "Expediente cerrado",
  cierre_gate: "Gate cerrado",
  baja_cuenta: "Cuenta dada de baja",
  correccion_datos_materiales: "Datos materiales corregidos",
  definicion_contrasena_enlace: "Contraseña definida con enlace",
  descarga_documento: "Documento descargado",
  documento_cargado: "Documento recibido",
  dato_contacto_revelado: "Dato de contacto revelado",
  dato_contacto_actualizado: "Teléfono de cuenta actualizado",
  dato_cuenta_actualizado: "Datos de cuenta actualizados",
  desbloqueo: "Cuenta desbloqueada",
  evidencia_externa_actualizada: "Evidencia externa actualizada",
  evidencia_externa_registrada: "Evidencia externa registrada",
  escaneo_verificado: "Escaneo verificado",
  evidencia_certificado_uiie_registrada: "Certificado UIIE registrado",
  evidencia_cfe_incompleto_registrada: "Reproceso CFE registrado",
  evidencia_contrato_registrada: "Contrato registrado",
  evidencia_firma_presencial_registrada: "Firma presencial registrada",
  evidencia_ingreso_acuse_registrada: "Acuse CFE registrado",
  evidencia_interconexion_registrada: "Interconexión registrada",
  evidencia_medidor_registrada: "Medidor registrado",
  evidencia_resolucion_cfe_registrada: "Oficio resolutivo registrado",
  evidencia_uiie_registrada: "Visita UIIE registrada",
  evidencia_alta_comercial_registrada: "Alta comercial registrada",
  login_bloqueado: "Inicio de sesión bloqueado",
  login_fallido: "Contraseña incorrecta",
  login_ok: "Inicio de sesión",
  logout: "Cierre de sesión",
  generacion_formato: "Formato generado",
  impresion_formato: "Formato preparado para impresión",
  invalidacion_formato_por_cambio: "Formato invalidado por cambio",
  mfa_descifrado_fallido: "Error al descifrar MFA",
  mfa_desafio: "Validación MFA solicitada",
  mfa_desvinculado: "MFA desvinculado",
  mfa_desvinculado_admin: "MFA desvinculado por administración",
  mfa_fallido: "Código MFA incorrecto",
  mfa_vinculado: "MFA vinculado",
  mfa_vinculacion_iniciada: "Vinculación MFA iniciada",
  notificacion_enviada: "Notificación enviada",
  no_aplica_requisito: "Requisito marcado como no aplica",
  oficio_resolutivo_registrado: "Oficio resolutivo registrado",
  observacion_requisito: "Requisito observado",
  reasignacion_responsable: "Responsable reasignado",
  reasignacion_responsable_idc: "Responsable IDC reasignado",
  recuperacion_cliente_generada: "Enlace de recuperación emitido",
  recuperacion_codigo_generado: "Código de recuperación emitido",
  recuperacion_codigo_usado: "Código de recuperación utilizado",
  recuperacion_codigo_vencido: "Código de recuperación vencido",
  recuperacion_codigo_agotado: "Código de recuperación agotado",
  recuperacion_limitada: "Solicitud de recuperación limitada",
  recuperacion_solicitada: "Recuperación solicitada",
  rechazo: "Solicitud rechazada",
  reactivacion_cuenta: "Cuenta reactivada",
  reapertura_gate: "Gate reabierto",
  registro: "Cuenta registrada",
  requisito_no_aplica: "Requisito marcado como no aplica",
  requisito_observado: "Requisito observado",
  requisito_validado: "Requisito validado",
  reset_contrasena: "Enlace para cambiar contraseña emitido",
  responsable_bloqueado: "Responsable bloqueado",
  revocacion_sesiones: "Sesiones revocadas",
  sesion_cuenta_revocada: "Sesión de cuenta cerrada",
  consulta_detalle_expediente: "Consulta de expediente",
  carga_documento: "Documento recibido",
  verificacion_escaneo: "Escaneo verificado",
  validacion_requisito: "Requisito validado",
  evidencia_cierre_registrada: "Cierre registrado",
  evidencia_visita_uiie_registrada: "Visita UIIE registrada",
};

const SAFE_METADATA_FIELDS = {
  email: "Cuenta intentada",
  expedientes_sin_responsable_activo: "Expedientes sin responsable activo",
  ip: "IP",
  mfa: "MFA",
  requested: "Solicitud",
  revoked: "Sesión revocada",
  field: "Dato de contacto",
  fields: "Campos actualizados",
  limit: "Límite aplicado",
} as const;

export type SafeMetadataItem = { label: string; value: string };

export function eventLabel(eventType: string): string {
  return AUDIT_EVENT_LABELS[eventType] ?? "Otro evento";
}

export function sanitizeAuditMetadata(value: unknown): SafeMetadataItem[] {
  if (typeof value !== "string") return [];
  let metadata: unknown;
  try {
    metadata = JSON.parse(value);
  } catch {
    return [];
  }
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return [];

  const record = metadata as Record<string, unknown>;
  const result: SafeMetadataItem[] = [];
  for (const [key, label] of Object.entries(SAFE_METADATA_FIELDS)) {
    const item = record[key];
    if (key === "email" && typeof item === "string") {
      const masked = maskEmail(item);
      if (masked) result.push({ label, value: masked });
    } else if (key === "ip" && typeof item === "string") {
      const truncated = truncateIp(item);
      if (truncated) result.push({ label, value: truncated });
    } else if (typeof item === "boolean") {
      result.push({ label, value: item ? "Sí" : "No" });
    } else if (key === "field" && typeof item === "string" && ["apellidos", "display_name", "email", "telefono_contacto"].includes(item)) {
      result.push({ label, value: item === "apellidos" ? "Apellidos" : item === "display_name" ? "Nombre(s)" : item === "email" ? "Correo" : "Teléfono" });
    } else if (key === "fields" && Array.isArray(item)) {
      const allowed = new Set(["apellidos", "display_name", "telefono_contacto"]);
      const labels: Record<string, string> = { apellidos: "Apellidos", display_name: "Nombre(s)", telefono_contacto: "Teléfono" };
      const fields = item.filter((field): field is string => typeof field === "string" && allowed.has(field));
      if (fields.length) result.push({ label, value: fields.map((field) => labels[field]).join(", ") });
    } else if (key === "limit" && (item === "email" || item === "ip")) {
      result.push({ label, value: item === "email" ? "Por correo" : "Por IP truncada" });
    } else if (key === "expedientes_sin_responsable_activo" && typeof item === "number" && Number.isSafeInteger(item) && item >= 0) {
      result.push({ label, value: String(item) });
    }
  }
  return result;
}
