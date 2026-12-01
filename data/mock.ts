// Datos de ejemplo. Más adelante vendrán de Supabase con esta misma forma.

import { ETAPAS, TRAMITE_FV_MT_LABEL } from "@/lib/etapas";
export { metas } from "@/lib/metas";

// Roles según ESPECIFICACION_PILOTO_MT_FV.md §2
export type Role = "cliente" | "gestor_tramites_cfe" | "coordinador_idc" | "admin_seguridad";
export type Estatus = "atrasado" | "riesgo" | "entiempo";

export const ROLE_LABEL: Record<Role, string> = {
  cliente: "Cliente",
  gestor_tramites_cfe: "Gestor CFE (inactivo)",
  coordinador_idc: "Gestor IDC",
  admin_seguridad: "Administrador de seguridad",
};

// Las 8 etapas G0-G7 del trámite de interconexión FV en MT.
export const GATES = ETAPAS.map((etapa, index) => ({ n: index + 1, code: etapa.code, nombre: etapa.nombre }));

export const expediente = {
  folio: "IDC-2026-021",
  tramite: TRAMITE_FV_MT_LABEL,
};

export const notificaciones = [
  { id: "n1", titulo: "Falta información en acta constitutiva", archivo: "IDC_ActaConstitutiva_021.pdf", urgente: true },
];

export const pendientes = [
  { id: "p1", titulo: "Cita única de firma: solicitud CFE y carta poder", archivo: "IDC_PaqueteFirma_021.pdf", urgente: true, hora: "12:03:07" },
];

export const procesos: {
  id: string; nombre: string; archivo: string; estatus: Estatus; detalle: string; gate: number;
}[] = [
  { id: "pr1", nombre: "Interconexión FV en MT", archivo: "IDC_SolicituddeInterconexión_021.pdf", estatus: "riesgo", detalle: "12:03:07", gate: 3 },
];

// ---------- Formatos CFE (datos de ejemplo) ----------

// Datos que ya estarían capturados en el expediente (se reutilizan al generar formatos)
export const datosExpediente: Record<string, string> = {
  razonSocial: "Industrias Ejemplo S.A. de C.V.",
  calle: "Blvd. Kino",
  numExterior: "123",
  numInterior: "B",
  colonia: "Centro",
  cp: "83010",
  municipio: "Hermosillo",
  estado: "Sonora",
};

// OJO: la lista real de documentos por trámite la debe confirmar IDC
export const documentosGD: { id: string; nombre: string; archivo: string | null }[] = [
  { id: "d1", nombre: "Identidad oficial (INE)", archivo: "INE_021.pdf" },
  { id: "d2", nombre: "Comprobante de domicilio", archivo: null },
  { id: "d3", nombre: "Acta constitutiva", archivo: "IDC_ActaConstitutiva_021.pdf" },
  { id: "d4", nombre: "RFC (constancia de situación fiscal)", archivo: "RFC_021.pdf" },
  { id: "d5", nombre: "Carta poder simple firmada", archivo: null },
];

export const formatosTramite: { id: string; nombre: string; archivo: string; completado: boolean }[] = [
  { id: "f-gd", nombre: "Solicitud de interconexión (F-01)", archivo: "IDC_SolicituddeInterconexión_021.pdf", completado: false },
  { id: "f-cp", nombre: "Carta poder para CFE (F-02)", archivo: "IDC_CartaPoder_021.pdf", completado: false },
];

export const camposFormato: { id: string; label: string; requerido?: boolean }[] = [
  { id: "razonSocial", label: "Razón social" },
  { id: "calle", label: "Calle" },
  { id: "numExterior", label: "No. exterior" },
  { id: "numInterior", label: "No. interior", requerido: false },
  { id: "colonia", label: "Colonia" },
  { id: "cp", label: "Código postal" },
  { id: "municipio", label: "Municipio" },
  { id: "estado", label: "Estado" },
];

// ---------- Panel del gestor (datos de ejemplo) ----------

// Correo de solicitudes desde variable de entorno (NEXT_PUBLIC_CONTACTO_IDC), nunca escrito en el código
export const CORREO_SOLICITUDES = process.env.NEXT_PUBLIC_CONTACTO_IDC ?? "";

// Ilustrativo
export const tendencia = [
  { semana: "S1", entiempo: 3, riesgo: 2, atrasado: 2 },
  { semana: "S2", entiempo: 4, riesgo: 2, atrasado: 1 },
  { semana: "S3", entiempo: 5, riesgo: 1, atrasado: 1 },
  { semana: "S4", entiempo: 5, riesgo: 2, atrasado: 0 },
  { semana: "S5", entiempo: 6, riesgo: 1, atrasado: 0 },
  { semana: "S6", entiempo: 7, riesgo: 1, atrasado: 0 },
];

export const pendientesGestor = [
  { id: "g1", titulo: "Revisar acta constitutiva observada", folio: "IDC-2026-021", urgente: true },
  { id: "g2", titulo: "Vence la vigencia del oficio resolutivo (2 meses)", folio: "IDC-2026-017", urgente: true },
  { id: "g3", titulo: "Llegó el oficio: agendar firma de contratos", folio: "IDC-2026-014", urgente: false },
];

export const tramites = [TRAMITE_FV_MT_LABEL];

export const proyectos: {
  folio: string; proyecto: string; cliente: string; tramite: string; estatus: Estatus; gate: number; responsable: string;
}[] = [
  { folio: "IDC-2026-021", proyecto: "Central FV 45.5 kWp planta Hermosillo", cliente: "Industrias Ejemplo S.A. de C.V.", tramite: "Interconexión FV MT", estatus: "riesgo", gate: 3, responsable: "Gestor IDC Demo" },
  { folio: "IDC-2026-017", proyecto: "Central FV parque industrial", cliente: "Parque Norte S.A.", tramite: "Interconexión FV MT", estatus: "atrasado", gate: 5, responsable: "Gestor IDC Demo" },
  { folio: "IDC-2026-014", proyecto: "Central FV bodega 2", cliente: "Logística Sonora S.A.", tramite: "Interconexión FV MT", estatus: "entiempo", gate: 6, responsable: "Gestor IDC Demo" },
  { folio: "IDC-2026-009", proyecto: "Paneles solares oficinas", cliente: "Despacho Ejemplo", tramite: "Interconexión FV MT", estatus: "entiempo", gate: 8, responsable: "Gestor IDC Demo" },
];

// Listado de expedientes y clientes del Gestor IDC en la demo (datos ficticios; no usa SQLite).
export const GESTOR_DEMO_ID = "demo-gestor";
export const filasListadoDemo: {
  id: string; folio: string; clienteId: string; cliente: string; gate: number; dia: number | null; plazo: number | null;
  estatus: Estatus; responsableId: string | null; responsable: string | null; tension: "MT" | "BT"; actualizado: string;
}[] = [
  { id: "IDC-2026-021", folio: "IDC-2026-021", clienteId: "c-industrias", cliente: "Industrias Ejemplo S.A. de C.V.", gate: 3, dia: 4, plazo: 4, estatus: "riesgo", responsableId: GESTOR_DEMO_ID, responsable: "Gestor IDC Demo", tension: "MT", actualizado: "2026-11-27T16:30:00.000Z" },
  { id: "IDC-2026-017", folio: "IDC-2026-017", clienteId: "c-parque", cliente: "Parque Norte S.A.", gate: 5, dia: 6, plazo: 4, estatus: "atrasado", responsableId: GESTOR_DEMO_ID, responsable: "Gestor IDC Demo", tension: "MT", actualizado: "2026-11-24T18:10:00.000Z" },
  { id: "IDC-2026-014", folio: "IDC-2026-014", clienteId: "c-logistica", cliente: "Logística Sonora S.A.", gate: 6, dia: 2, plazo: 3, estatus: "entiempo", responsableId: GESTOR_DEMO_ID, responsable: "Gestor IDC Demo", tension: "MT", actualizado: "2026-11-26T15:00:00.000Z" },
  { id: "IDC-2026-009", folio: "IDC-2026-009", clienteId: "c-despacho", cliente: "Despacho Ejemplo", gate: 8, dia: 1, plazo: 2, estatus: "entiempo", responsableId: GESTOR_DEMO_ID, responsable: "Gestor IDC Demo", tension: "MT", actualizado: "2026-11-25T20:45:00.000Z" },
  { id: "IDC-2026-023", folio: "IDC-2026-023", clienteId: "c-parque", cliente: "Parque Norte S.A.", gate: 2, dia: 1, plazo: 3, estatus: "entiempo", responsableId: "demo-gestor-2", responsable: "Gestora IDC Demo Dos", tension: "BT", actualizado: "2026-11-30T17:20:00.000Z" },
  { id: "IDC-2026-024", folio: "IDC-2026-024", clienteId: "c-comercial", cliente: "Comercial Ficticia S.A.", gate: 1, dia: 3, plazo: 1, estatus: "atrasado", responsableId: "demo-gestor-2", responsable: "Gestora IDC Demo Dos", tension: "BT", actualizado: "2026-11-23T19:05:00.000Z" },
  { id: "IDC-2026-025", folio: "IDC-2026-025", clienteId: "c-logistica", cliente: "Logística Sonora S.A.", gate: 4, dia: 3, plazo: 3, estatus: "riesgo", responsableId: "demo-gestor-2", responsable: "Gestora IDC Demo Dos", tension: "MT", actualizado: "2026-11-29T14:15:00.000Z" },
];

export type EstadoUsuario = "pendiente" | "activo" | "bloqueado" | "baja";
export const usuariosIniciales: { id: string; nombre: string; rol: Role; estado: EstadoUsuario }[] = [
  { id: "u1", nombre: "Prudencio Villa Buenaventura", rol: "cliente", estado: "pendiente" },
  { id: "u2", nombre: "Gestor IDC Demo", rol: "coordinador_idc", estado: "activo" },
  { id: "u3", nombre: "Crecencio Chaparro Moreno", rol: "gestor_tramites_cfe", estado: "bloqueado" },
];
