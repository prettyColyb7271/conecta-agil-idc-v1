"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Panel, SmallButton } from "@/components/ui";
import { ETAPAS, REQUISITOS_POST_INSTALACION, REQUISITOS_PRE_FIRMA, esPostInstalacion } from "@/lib/etapas";
import { encabezadoGate, gateActual } from "@/lib/semaforo";
import RegistrarEventos from "@/components/RegistrarEventos";
import ReprocesoCfe from "@/components/ReprocesoCfe";
import { etiquetaGate, traducirGateMensaje } from "@/lib/gate-display";
import { alertaVigenciaOficio } from "@/lib/vigencia-oficio";
import AlertaVigenciaOficioBanner from "@/components/AlertaVigenciaOficio";
import { formatoFecha } from "@/lib/fechas";
import { plazoGate } from "@/lib/plazos";
import { useT } from "@/components/useT";
import { fmt, gateTexto } from "@/lib/i18n";

type Requirement = {
  requirement_code: string;
  name: string;
  status: string;
  tipo: string;
  integra: string;
  sensible: number;
  validaciones: string;
  updated_at?: string;
  document_id: string | null;
  version_id: string | null;
  versions: Array<{ id: string; version_number: number; original_filename: string; created_at: string; uploaded_by_current_user: number }>;
  observations: Array<{ visibility: string; body: string; created_at?: string }>;
};
type Pending = { kind: string; expedienteId: string; folio: string; requirementCode?: string; label: string };
type Gate = { gate_code: string; status: string; inicio_at?: string | null; plazo_dias_habiles?: number | null };
type Expediente = { id: string; folio: string; cliente_nombre: string };
type Template = { id: string; code: string; version: number; sha256: string; active: number };
type Format = { document_id: string; document_type: string; status: string; version_id: string; version_number: number; original_filename: string };
type ExternalEvent = { event_type: string; event_date: string; document_id: string | null; description: string; resultado: string | null; vence_at: string | null; subgate_requerido: number; subgate_document_id: string | null; medio: string | null; solicitud_numero: string | null; sequence: number; requiere_nueva_firma: number };
type Reproceso = { fecha: string; mensaje: string; requirementCodes: string[] };
type Aviso = { ok: boolean; text: string };
type Firma = { fecha: string; lugar: string; solicitante: string; otorgante: string; apoderado: string; testigo1: string; testigo2: string; evidencia: File | null };
const firmaVacia = (): Firma => ({ fecha: "", lugar: "", solicitante: "", otorgante: "", apoderado: "", testigo1: "", testigo2: "", evidencia: null });
const FIRMAS = [{ formato: "F-01", requisito: "R01" }, { formato: "F-02", requisito: "R07" }] as const;
const FIRMANTES = [
  { campo: "solicitante", label: "Solicitante" }, { campo: "otorgante", label: "Otorgante" },
  { campo: "apoderado", label: "Apoderado" }, { campo: "testigo1", label: "Testigo 1" }, { campo: "testigo2", label: "Testigo 2" },
] as const;

function gatesCompletos(gates: Gate[] | undefined): gates is Gate[] {
  return Array.isArray(gates) && gates.length === ETAPAS.length && ETAPAS.every((etapa) => gates.some((gate) => gate.gate_code === etapa.code));
}

// Semáforo de cada requisito: gris = falta, ámbar = por revisar, rojo = observado, verde = listo, azul = formato.
const ESTADOS: Record<string, { label: string; color: string; grupo: "pendiente" | "revisar" | "observado" | "listo" }> = {
  requerido: { label: "Pendiente de carga", color: "#94a3b8", grupo: "pendiente" },
  en_captura: { label: "En captura", color: "#94a3b8", grupo: "pendiente" },
  cargado: { label: "Por revisar", color: "#f59e0b", grupo: "revisar" },
  en_revision_idc: { label: "Por revisar", color: "#f59e0b", grupo: "revisar" },
  escaneo_recibido: { label: "Escaneo por verificar", color: "#f59e0b", grupo: "revisar" },
  observado: { label: "Observado", color: "#ef4444", grupo: "observado" },
  invalidado_por_cambio: { label: "Invalidado por cambio", color: "#ef4444", grupo: "observado" },
  vencido: { label: "Vencido", color: "#ef4444", grupo: "observado" },
  validado_idc: { label: "Validado", color: "#22c55e", grupo: "listo" },
  escaneo_verificado_idc: { label: "Firmado y verificado", color: "#22c55e", grupo: "listo" },
  no_aplica_justificado: { label: "No aplica", color: "#22c55e", grupo: "listo" },
  pdf_generado: { label: "Formato generado", color: "#3b82f6", grupo: "revisar" },
  pendiente_firma_presencial: { label: "Pendiente de firma", color: "#f59e0b", grupo: "revisar" },
};
const estado = (status: string) => ESTADOS[status] ?? { label: status, color: "#94a3b8", grupo: "pendiente" as const };
const GATE_STATUS: Record<string, string> = { cerrado: "Cerrado", abierto: "Abierto", bloqueado: "Bloqueado", pendiente: "Pendiente", observado: "Observado" };

// Qué exige cada gate para cerrarse (resumen de lib/data/gates.ts).
const EXIGE: Record<string, { requisitos?: readonly string[]; evidencias?: string[] }> = {
  G0: { evidencias: ["Cliente, responsable IDC y aviso de privacidad aceptado"] },
  G1: { requisitos: REQUISITOS_PRE_FIRMA },
  G2: { evidencias: ["Escaneos firmados de R01 y R07 verificados", "Evidencia de la firma presencial"] },
  G3: { requisitos: REQUISITOS_POST_INSTALACION, evidencias: ["Acuse de CFE con medio y número de solicitud"] },
  G4: { evidencias: ["Oficio resolutivo con vigencia y resultado"] },
  G5: { evidencias: ["Contrato de interconexión firmado"] },
  G6: { requisitos: Array.from({ length: 17 }, (_, index) => `U${String(index + 1).padStart(2, "0")}`), evidencias: ["Visita y certificado UIIE"] },
  G7: { evidencias: ["Medidor, interconexión, alta comercial y cierre", "Lo cierra un Gestor IDC distinto del responsable"] },
};

const FORMATOS = [
  { code: "F-01", nombre: "Solicitud de interconexión" },
  { code: "F-02", nombre: "Carta poder CFE" },
  { code: "F-03", nombre: "Carta poder UIIE" },
  { code: "F-04", nombre: "Ficha de datos" },
  { code: "F-05", nombre: "Memoria de cálculo" },
  { code: "F-06", nombre: "Carátula del expediente" },
];

const FILTROS = [
  { id: "todos", label: "Todos" },
  { id: "revisar", label: "Por revisar" },
  { id: "observado", label: "Observados" },
  { id: "pendiente", label: "Pendientes" },
  { id: "listo", label: "Listos" },
] as const;

function Punto({ color }: { color: string }) {
  return <span className="inline-block h-3 w-3 shrink-0 rounded-full" style={{ background: color }} aria-hidden />;
}

export default function LocalGestorReview({ usuarioId, inhabiles = [] }: { usuarioId: string; inhabiles?: string[] }) {
  const { t, idioma } = useT();
  const tx = useCallback((texto: string) => t.revision[texto] ?? texto, [t]);
  const eg = (code: string) => gateTexto(etiquetaGate(code), idioma);
  const [expedientes, setExpedientes] = useState<Expediente[]>([]);
  const [selId, setSelId] = useState<string>("");
  const [requirements, setRequirements] = useState<Requirement[]>([]);
  const [gates, setGates] = useState<Gate[]>([]);
  const [formats, setFormats] = useState<Format[]>([]);
  const [eventos, setEventos] = useState<ExternalEvent[]>([]);
  const [reproceso, setReproceso] = useState<Reproceso | null>(null);
  const [responsableId, setResponsableId] = useState<string | null>(null);
  const [firma, setFirma] = useState<Firma>(firmaVacia);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [scope, setScope] = useState<"mine" | "all">("all");
  const [gateSel, setGateSel] = useState<string>("");
  const [grupo, setGrupo] = useState<"R" | "U">("R");
  const [filtro, setFiltro] = useState<(typeof FILTROS)[number]["id"]>("todos");
  const [abierto, setAbierto] = useState<string | null>(null);
  const [form, setForm] = useState<{ code: string; action: "observe" | "not_applicable"; reason: string; visibility: "cliente" | "interno_idc" } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [foco, setFoco] = useState<string | null>(null);
  const [verHistorial, setVerHistorial] = useState(false);
  const [cargadoId, setCargadoId] = useState<string>("");
  const [estadoCarga, setEstadoCarga] = useState<"cargando" | "error" | "listo">("cargando");
  const [errorCarga, setErrorCarga] = useState<string>("");
  const filas = useRef<Record<string, HTMLElement | null>>({});
  const seleccionActual = useRef("");
  const solicitudDetalle = useRef(0);
  const firmaEnCurso = useRef(false);

  const notificar = (next: Aviso) => {
    setAviso(next);
    if (next.ok) window.setTimeout(() => setAviso((current) => (current === next ? null : current)), 7000);
  };

  const cargarDetalle = useCallback(async (id: string) => {
    if (!id || id !== seleccionActual.current) return;
    const solicitud = ++solicitudDetalle.current;
    setEstadoCarga("cargando");
    setErrorCarga("");
    try {
      const responses = await Promise.all([
        fetch(`/api/expedientes/${id}/requirements/R01`),
        fetch(`/api/expedientes/${id}/gates`),
        fetch(`/api/expedientes/${id}/formats`),
        fetch(`/api/expedientes/${id}`),
      ]);
      const [review, gateData, formatData, expedienteData] = await Promise.all(responses.map((response) => response.json())) as [
        { requirements?: Requirement[]; error?: string }, { gates?: Gate[]; error?: string }, { formats?: Format[]; error?: string },
        { expediente?: { external_events?: ExternalEvent[]; gestor_id: string | null; reproceso_cfe: Reproceso | null }; error?: string },
      ];
      const bodies = [review, gateData, formatData, expedienteData];
      const fallo = responses.findIndex((response) => !response.ok);
      if (fallo !== -1) throw new Error(traducirGateMensaje(bodies[fallo].error ?? tx("No fue posible consultar el expediente.")));
      if (!Array.isArray(review.requirements) || !Array.isArray(formatData.formats) || !Array.isArray(expedienteData.expediente?.external_events) || !gatesCompletos(gateData.gates)) {
        throw new Error(tx("La respuesta del expediente está incompleta."));
      }
      if (solicitud !== solicitudDetalle.current || id !== seleccionActual.current) return;
      const nextGates = gateData.gates;
      setRequirements(review.requirements);
      setGates(nextGates);
      setFormats(formatData.formats);
      setEventos(expedienteData.expediente.external_events);
      setReproceso(expedienteData.expediente.reproceso_cfe);
      setResponsableId(expedienteData.expediente.gestor_id);
      setCargadoId(id);
      setGateSel((current) => current || ETAPAS[gateActual(nextGates) - 1].code);
      setEstadoCarga("listo");
    } catch (error) {
      if (solicitud !== solicitudDetalle.current || id !== seleccionActual.current) return;
      setCargadoId(id);
      setEstadoCarga("error");
      setErrorCarga(traducirGateMensaje(error instanceof Error ? error.message : tx("Error inesperado al consultar el expediente.")));
    }
  }, [tx]);

  const cargarPendientes = useCallback(async () => {
    const data = await fetch(`/api/gestor/pendientes?scope=${scope}`).then((response) => response.json()) as { pendientes?: Pending[] };
    setPending(data.pendientes ?? []);
  }, [scope]);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      const [list, templateData] = await Promise.all([
        fetch("/api/expedientes").then((response) => response.json()) as Promise<{ expedientes?: Expediente[] }>,
        fetch("/api/templates").then((response) => response.json()) as Promise<{ templates?: Template[] }>,
      ]);
      setExpedientes(list.expedientes ?? []);
      const solicitado = new URLSearchParams(window.location.search).get("expediente");
      setSelId((current) => current || list.expedientes?.find((item) => item.id === solicitado)?.id || list.expedientes?.[0]?.id || "");
      setTemplates(templateData.templates ?? []);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    seleccionActual.current = selId;
    const timer = window.setTimeout(() => { void cargarDetalle(selId); }, 0);
    return () => window.clearTimeout(timer);
  }, [selId, cargarDetalle]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void cargarPendientes(); }, 0);
    return () => window.clearTimeout(timer);
  }, [cargarPendientes]);
  useEffect(() => {
    const actualizar = () => { void cargarPendientes(); };
    window.addEventListener("conecta-mensajes-actualizados", actualizar);
    return () => window.removeEventListener("conecta-mensajes-actualizados", actualizar);
  }, [cargarPendientes]);
  // Al llegar desde un pendiente: lleva la vista al requisito y lo resalta.
  useEffect(() => {
    if (!foco || cargadoId !== selId) return;
    const fila = filas.current[foco];
    if (!fila) return;
    const scroll = window.setTimeout(() => fila.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
    const timer = window.setTimeout(() => setFoco(null), 3000);
    return () => { window.clearTimeout(scroll); window.clearTimeout(timer); };
  }, [foco, cargadoId, selId, requirements]);

  const expediente = expedientes.find((item) => item.id === selId) ?? null;

  async function refrescar() {
    await Promise.all([cargarDetalle(selId), cargarPendientes()]);
  }

  async function revisar(code: string, action: "validate" | "observe" | "not_applicable", reason?: string, visibility: "cliente" | "interno_idc" = "cliente") {
    setOcupado(code);
    try {
      const response = await fetch(`/api/expedientes/${selId}/requirements/${code}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, reason, visibility }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      const verbo = action === "validate" ? "validado" : action === "observe" ? "observado" : "marcado como no aplica";
      notificar(response.ok ? { ok: true, text: `${code} ${tx(verbo)}.` } : { ok: false, text: traducirGateMensaje(body.error ?? tx("No fue posible actualizar.")) });
      if (response.ok) { setForm(null); await refrescar(); }
    } finally {
      setOcupado(null);
    }
  }

  async function respuesta<T>(response: Response): Promise<T> {
    const body = await response.json() as T & { error?: string };
    if (!response.ok) throw new Error(traducirGateMensaje(body.error ?? `Error HTTP ${response.status}.`));
    return body;
  }

  async function marcarFirma(formatCode: string, versionId: string) {
    setOcupado(formatCode);
    try {
      await respuesta(await fetch(`/api/expedientes/${selId}/formats`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "print", formatCode, versionId }),
      }));
      notificar({ ok: true, text: fmt(tx("{code} marcado para firma."), { code: formatCode }) });
      await refrescar();
    } catch (error) {
      notificar({ ok: false, text: traducirGateMensaje(error instanceof Error ? error.message : tx("No fue posible marcar el formato.")) });
    } finally {
      setOcupado(null);
    }
  }

  async function subirEscaneo(requirementCode: string, sourceVersionId: string, file: File) {
    setOcupado(requirementCode);
    try {
      const data = new FormData();
      data.set("requirementCode", requirementCode);
      data.set("sourceVersionId", sourceVersionId);
      data.set("file", file);
      await respuesta(await fetch(`/api/expedientes/${selId}/documents`, { method: "POST", body: data }));
      notificar({ ok: true, text: fmt(tx("{code}: escaneo recibido. Lo verifica otro Gestor IDC."), { code: requirementCode }) });
      await refrescar();
    } catch (error) {
      notificar({ ok: false, text: traducirGateMensaje(error instanceof Error ? error.message : tx("No fue posible subir el escaneo.")) });
    } finally {
      setOcupado(null);
    }
  }

  async function verificarEscaneo(requirementCode: string, versionId: string) {
    setOcupado(requirementCode);
    try {
      await respuesta(await fetch(`/api/expedientes/${selId}/requirements/${requirementCode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "verify_scan", versionId }),
      }));
      notificar({ ok: true, text: fmt(tx("{code}: escaneo verificado."), { code: requirementCode }) });
      await refrescar();
    } catch (error) {
      notificar({ ok: false, text: traducirGateMensaje(error instanceof Error ? error.message : tx("No fue posible verificar el escaneo.")) });
    } finally {
      setOcupado(null);
    }
  }

  async function registrarFirma() {
    if (firmaEnCurso.current) return;
    if (!firma.evidencia) {
      notificar({ ok: false, text: tx("Selecciona la evidencia de la firma presencial.") });
      return;
    }
    firmaEnCurso.current = true;
    setOcupado("firma");
    const firmantes = [
      `Solicitante: ${firma.solicitante.trim()}`, `Otorgante: ${firma.otorgante.trim()}`,
      `Apoderado: ${firma.apoderado.trim()}`, `Testigo 1: ${firma.testigo1.trim()}`, `Testigo 2: ${firma.testigo2.trim()}`,
    ];
    const description = "Firma presencial";
    const lugar = firma.lugar.trim();
    try {
      const data = new FormData();
      data.set("eventType", "firma_presencial");
      data.set("eventDate", firma.fecha);
      data.set("description", `${description} · Lugar: ${lugar} · Firmantes: ${firmantes.join(", ")}`);
      data.set("file", firma.evidencia);
      const uploaded = await respuesta<{ document: { documentId: string } }>(await fetch(`/api/expedientes/${selId}/documents`, { method: "POST", body: data }));
      await respuesta(await fetch(`/api/expedientes/${selId}/gates`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "event", eventType: "firma_presencial", eventDate: firma.fecha, description, lugar, firmantes, documentId: uploaded.document.documentId }),
      }));
      setFirma(firmaVacia());
      notificar({ ok: true, text: tx("Firma presencial registrada.") });
      await refrescar();
    } catch (error) {
      notificar({ ok: false, text: traducirGateMensaje(error instanceof Error ? error.message : tx("No fue posible registrar la firma.")) });
      await cargarDetalle(selId);
    } finally {
      firmaEnCurso.current = false;
      setOcupado(null);
    }
  }

  async function subir(code: string, file: File) {
    setOcupado(code);
    try {
      const data = new FormData();
      data.set("requirementCode", code);
      data.set("file", file);
      const response = await fetch(`/api/expedientes/${selId}/documents`, { method: "POST", body: data });
      const body = await response.json().catch(() => ({})) as { error?: string };
      notificar(response.ok ? { ok: true, text: fmt(tx("{code}: documento cargado. Otro Gestor IDC debe validarlo."), { code }) } : { ok: false, text: traducirGateMensaje(body.error ?? tx("No fue posible cargar el documento.")) });
      if (response.ok) await refrescar();
    } catch (error) {
      notificar({ ok: false, text: traducirGateMensaje(error instanceof Error ? error.message : tx("No fue posible cargar el documento.")) });
    } finally {
      setOcupado(null);
    }
  }

  async function cerrarGate(code: string) {
    if (!window.confirm(fmt(tx("¿Cerrar {gate}? Se abrirá la etapa siguiente."), { gate: eg(code) }))) return;
    setOcupado(code);
    try {
      const response = await fetch(`/api/expedientes/${selId}/gates`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "close", gateCode: code }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string; gates?: Gate[] };
      if (selId !== seleccionActual.current) return;
      notificar(response.ok ? { ok: true, text: fmt(tx("{gate} cerrado."), { gate: eg(code) }) } : { ok: false, text: traducirGateMensaje(body.error ?? tx("No fue posible cerrar el gate.")) });
      if (response.ok) {
        if (!gatesCompletos(body.gates)) {
          notificar({ ok: false, text: tx("La respuesta del expediente está incompleta.") });
          await cargarDetalle(selId);
          return;
        }
        const next = body.gates;
        setGates(next);
        setGateSel(ETAPAS[gateActual(next) - 1].code);
        await cargarPendientes();
      }
    } catch (error) {
      notificar({ ok: false, text: traducirGateMensaje(error instanceof Error ? error.message : tx("No fue posible cerrar el gate.")) });
    } finally {
      setOcupado(null);
    }
  }

  async function generar(code: string) {
    setOcupado(code);
    try {
      const response = await fetch(`/api/expedientes/${selId}/formats`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "generate", formatCode: code }),
      });
      const body = await response.json().catch(() => ({})) as { error?: string };
      notificar(response.ok ? { ok: true, text: fmt(tx("{code} generado."), { code }) } : { ok: false, text: traducirGateMensaje(body.error ?? tx("No fue posible generar el formato.")) });
      if (response.ok) await cargarDetalle(selId);
    } finally {
      setOcupado(null);
    }
  }

  function irAPendiente(item: Pending) {
    if (item.expedienteId !== selId) seleccionarExpediente(item.expedienteId);
    if (item.kind === "mensaje") {
      window.dispatchEvent(new CustomEvent("conecta-abrir-mensajes", { detail: { expedienteId: item.expedienteId } }));
    }
    if (item.requirementCode) {
      setGrupo(item.requirementCode.startsWith("U") ? "U" : "R");
      setFiltro("todos");
      setAbierto(item.requirementCode);
      setFoco(item.requirementCode);
    }
  }

  function seleccionarExpediente(id: string) {
    if (ocupado !== null) return;
    seleccionActual.current = id;
    solicitudDetalle.current += 1;
    setSelId(id);
    setGateSel("");
    setAbierto(null);
    setForm(null);
    setRequirements([]);
    setGates([]);
    setFormats([]);
    setEventos([]);
    setReproceso(null);
    setResponsableId(null);
    setFirma(firmaVacia());
    setEstadoCarga("cargando");
  }

  if (!expedientes.length) return <Panel title={tx("Revisión del expediente")}><p className="text-sm">{tx("No hay expedientes para revisar.")}</p></Panel>;

  const avanceEstado = cargadoId === selId ? estadoCarga : "cargando";
  const alertaOficio = avanceEstado === "listo" ? alertaVigenciaOficio(gates, eventos) : null;
  const statusGate = (code: string) => avanceEstado === "listo" ? gates.find((gate) => gate.gate_code === code)?.status ?? "bloqueado" : "bloqueado";
  const etapaSel = ETAPAS.find((etapa) => etapa.code === gateSel) ?? ETAPAS[0];
  const exige = EXIGE[etapaSel.code] ?? {};
  const g1Cerrado = statusGate("G1") === "cerrado";
  const delGrupo = requirements.filter((item) => item.requirement_code.startsWith(grupo));
  const listos = delGrupo.filter((item) => estado(item.status).grupo === "listo").length;
  const visibles = delGrupo.filter((item) => filtro === "todos" || estado(item.status).grupo === filtro);
  const cuenta = (id: (typeof FILTROS)[number]["id"]) => id === "todos" ? delGrupo.length : delGrupo.filter((item) => estado(item.status).grupo === id).length;
  const formato = (code: string) => formats.find((item) => item.document_type.includes(code));
  const ultimoReprocesoFirma = Math.max(0, ...eventos.filter((item) => item.event_type === "cfe_incompleto" && item.requiere_nueva_firma).map((item) => item.sequence));
  const firmaRegistrada = eventos.some((item) => item.event_type === "firma_presencial" && item.sequence > ultimoReprocesoFirma && item.document_id &&
    ["Lugar:", "Solicitante:", "Otorgante:", "Apoderado:", "Testigo 1:", "Testigo 2:"].every((label) => item.description.includes(label)));
  const faltantesG2 = [
    ...FIRMAS.filter(({ requisito }) => requirements.find((item) => item.requirement_code === requisito)?.status !== "escaneo_verificado_idc").map(({ requisito }) => fmt(tx("Escaneo {r} verificado"), { r: requisito })),
    ...(!firmaRegistrada ? [tx("Firma presencial registrada")] : []),
  ];
  const firmaCompleta = Boolean(firma.fecha && firma.lugar.trim() && firma.evidencia && FIRMANTES.every(({ campo }) => firma[campo].trim()));
  const plantillas = Array.from(new Set(templates.map((template) => template.code))).sort().map((code) => ({
    code,
    activa: templates.find((template) => template.code === code && template.active),
    anteriores: templates.filter((template) => template.code === code && !template.active),
  }));

  return (
    <>
      <Panel title={tx("Revisión del expediente")}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="text-xs font-bold">
            {tx("Expediente")}
            <select
              value={selId}
              disabled={ocupado !== null}
              onChange={(event) => seleccionarExpediente(event.target.value)}
              className="mt-1 block w-72 max-w-full rounded border border-[#1b3d66] bg-white px-2 py-1.5 text-sm font-normal text-[#0d1f33]"
            >
              {expedientes.map((item) => <option key={item.id} value={item.id}>{item.folio} · {item.cliente_nombre}</option>)}
            </select>
          </label>
          <p className="text-sm">
            <b>{expediente?.folio}</b> · {tx("Gate actual:")}{" "}
            <b>{gateTexto(tx(encabezadoGate(gates, avanceEstado)), idioma)}</b>
            {avanceEstado === "error" && <button type="button" className="ml-2 underline" onClick={() => void cargarDetalle(selId)}>{tx("Reintentar")}</button>}
          </p>
        </div>
        {avanceEstado === "error" && errorCarga && <p role="alert" className="mt-2 text-sm text-red-800">{errorCarga}</p>}
        {alertaOficio && <AlertaVigenciaOficioBanner alerta={alertaOficio} esGestor />}
        {aviso && (
          <p role={aviso.ok ? "status" : "alert"} className={`mt-3 flex items-center gap-2 rounded px-3 py-2 text-sm font-bold ${aviso.ok ? "bg-emerald-100 text-emerald-900" : "bg-red-100 text-red-800"}`}>
            <Punto color={aviso.ok ? "#22c55e" : "#ef4444"} /> {aviso.text}
          </p>
        )}
      </Panel>

      {/* Línea de gates interactiva (mismo diseño que el portal del cliente) */}
      {avanceEstado === "listo" && <section aria-label={tx("Gates del expediente")} className="rounded-sm bg-[#cfe0f1] px-3 py-4 text-[#0d1f33]">
        <p className="mb-3 text-center text-xs font-bold">{tx("Gates del trámite · haz clic en uno para ver qué exige")}</p>
        <div className="relative mx-auto max-w-4xl">
          <div className="absolute left-[6%] right-[6%] top-6 hidden h-1.5 bg-[#0d1f33] sm:block" aria-hidden />
          <ol className="relative grid grid-cols-4 gap-y-3 text-center sm:grid-cols-8">
            {ETAPAS.map((etapa, index) => {
              const status = statusGate(etapa.code);
              const activo = gateSel === etapa.code;
              const gate = gates.find((item) => item.gate_code === etapa.code);
              const plazo = status === "abierto" && gate ? plazoGate(gate, new Date(), inhabiles) : null;
              return (
                <li key={etapa.code}>
                  <button
                    onClick={() => setGateSel(etapa.code)}
                    aria-pressed={activo}
                    className="group flex w-full flex-col items-center"
                  >
                    <span className={`flex h-12 w-12 items-center justify-center rounded-full border-4 text-lg font-black transition group-hover:scale-110 ${activo ? "border-[#10c98a]" : "border-[#0d1f33]"} ${status === "cerrado" ? "bg-[#5885b1] text-white" : status === "abierto" ? "animate-pulse bg-[#10c98a] text-[#0d1f33]" : "bg-[#b6cde3] text-[#5885b1]"}`}>
                      {status === "cerrado" ? "✓" : ""}
                    </span>
                    <span className="mt-1 text-xs font-bold">Gate {index + 1}</span>
                    <span className="text-[11px] leading-tight">{(t.gates as Record<string, string>)[etapa.code] ?? etapa.nombre}</span>
                    {plazo?.vence && <span className="mt-1 text-[10px] leading-tight">
                      {fmt(tx("Día {n} de {m} · vence {fecha}"), { n: plazo.transcurridos, m: plazo.dias, fecha: formatoFecha(plazo.vence) })}
                    </span>}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="mx-auto mt-4 max-w-4xl rounded-sm bg-[#b6cde3] p-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-bold">{eg(etapaSel.code)}</p>
              <p className="text-xs text-slate-700">{tx(etapaSel.pasos)} · {tx(etapaSel.descripcion)}</p>
            </div>
            <span className="flex items-center gap-2 text-xs font-bold">
              <Punto color={statusGate(etapaSel.code) === "cerrado" ? "#22c55e" : statusGate(etapaSel.code) === "abierto" ? "#f59e0b" : "#94a3b8"} />
              {tx(GATE_STATUS[statusGate(etapaSel.code)] ?? statusGate(etapaSel.code))}
            </span>
          </div>
          {exige.requisitos && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {exige.requisitos.map((code) => {
                const req = requirements.find((item) => item.requirement_code === code);
                const info = estado(req?.status ?? "requerido");
                return (
                  <button
                    key={code}
                    title={`${req?.name ?? code} · ${tx(info.label)}`}
                    onClick={() => { setGrupo(code.startsWith("U") ? "U" : "R"); setFiltro("todos"); setAbierto(code); setFoco(code); }}
                    className="flex items-center gap-1 rounded bg-white px-2 py-0.5 text-xs font-bold hover:ring-2 hover:ring-[#5885b1]"
                  >
                    <Punto color={info.color} /> {code}
                  </button>
                );
              })}
            </div>
          )}
          {exige.evidencias && <ul className="mt-2 list-inside list-disc text-xs">{exige.evidencias.map((item) => <li key={item}>{tx(item)}</li>)}</ul>}
          {etapaSel.code === "G1" && reproceso && <ReprocesoCfe reproceso={reproceso} requirements={requirements} gestor />}
          {etapaSel.code === "G2" && (
            <div className="mt-4 space-y-3 rounded bg-white p-3">
              <p className="text-sm font-bold">{tx("Firma presencial y escaneos")}</p>
              {!g1Cerrado && <p className="text-xs">{fmt(tx("Disponible después de cerrar {gate}."), { gate: eg("G1") })}</p>}
              {g1Cerrado && FIRMAS.map(({ formato: formatCode, requisito }) => {
                const doc = formato(formatCode);
                const req = requirements.find((item) => item.requirement_code === requisito);
                const ultima = req?.versions[0];
                const pendiente = statusGate("G2") === "abierto";
                return (
                  <div key={formatCode} className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#cfe0f1] p-2 text-xs">
                    <span><b>{formatCode} · {requisito}</b> · {req ? tx(estado(req.status).label) : tx("Sin requisito")}</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {pendiente && doc && req?.status === "pdf_generado" && (
                        <button type="button" disabled={ocupado !== null} onClick={() => void marcarFirma(formatCode, doc.version_id)} className="rounded bg-[#0d1f33] px-3 py-1 font-semibold text-white disabled:opacity-50">{tx("Marcar para firma")}</button>
                      )}
                      {pendiente && req?.status === "pendiente_firma_presencial" && req.version_id && (
                        <label className="cursor-pointer rounded bg-[#5885b1] px-3 py-1 font-semibold text-white focus-within:ring-2 focus-within:ring-sky-400">
                          {tx("Subir escaneo firmado")}
                          <input type="file" className="sr-only" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" aria-label={fmt(tx("Subir escaneo firmado {r}"), { r: requisito })} disabled={ocupado !== null}
                            onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file && req.version_id) void subirEscaneo(requisito, req.version_id, file); }} />
                        </label>
                      )}
                      {pendiente && req?.status === "escaneo_recibido" && ultima && (
                        <button type="button" disabled={ocupado !== null || ultima.uploaded_by_current_user !== 0} onClick={() => void verificarEscaneo(requisito, ultima.id)} className="rounded bg-emerald-600 px-3 py-1 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
                          {ultima.uploaded_by_current_user === 1 ? tx("Lo verifica otro Gestor IDC") : ultima.uploaded_by_current_user === 0 ? tx("Verificar escaneo") : tx("No se pudo identificar al cargador")}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {g1Cerrado && statusGate("G2") === "abierto" && !firmaRegistrada && (
                <form className="grid gap-2 rounded bg-[#cfe0f1] p-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); if (firmaCompleta) void registrarFirma(); }}>
                  <p className="text-xs font-bold sm:col-span-2">{tx("Registrar firma presencial")}</p>
                  <label className="text-xs font-bold">{tx("Fecha")}<input required type="date" value={firma.fecha} onChange={(event) => setFirma({ ...firma, fecha: event.target.value })} className="mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 font-normal" /></label>
                  <label className="text-xs font-bold">{tx("Lugar")}<input required value={firma.lugar} onChange={(event) => setFirma({ ...firma, lugar: event.target.value })} className="mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 font-normal" /></label>
                  {FIRMANTES.map(({ campo, label }) => (
                    <label key={campo} className="text-xs font-bold">{tx(label)}<input required value={firma[campo]} onChange={(event) => setFirma({ ...firma, [campo]: event.target.value })} className="mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 font-normal" /></label>
                  ))}
                  <label className="text-xs font-bold">{tx("Foto o PDF de evidencia")}<input required type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setFirma({ ...firma, evidencia: event.target.files?.[0] ?? null })} className="mt-1 block w-full font-normal" /></label>
                  <div className="sm:col-span-2"><button type="submit" disabled={!firmaCompleta || ocupado !== null} className="rounded bg-[#0d1f33] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{ocupado === "firma" ? tx("Registrando…") : tx("Registrar firma presencial")}</button></div>
                </form>
              )}
              <div className="text-xs">
                <p className="font-bold">{fmt(tx("Qué falta para cerrar {gate}"), { gate: eg("G2") })}</p>
                {faltantesG2.length ? <ul className="list-inside list-disc">{faltantesG2.map((item) => <li key={item}>{item}</li>)}</ul> : <p>{tx("No falta nada.")}</p>}
              </div>
            </div>
          )}
          {["G3", "G4", "G5", "G6", "G7"].includes(etapaSel.code) && (
            <RegistrarEventos
              key={`${selId}-${etapaSel.code}`}
              expedienteId={selId}
              gate={etapaSel.code}
              abierto={statusGate(etapaSel.code) === "abierto"}
              responsableActual={responsableId === usuarioId}
              requirements={requirements}
              eventos={eventos}
              ocupado={ocupado}
              setOcupado={setOcupado}
              notificar={notificar}
              refrescar={refrescar}
              cerrar={cerrarGate}
              verUiie={() => { setGrupo("U"); setFiltro("todos"); document.getElementById("requisitos-expediente")?.scrollIntoView({ behavior: "smooth" }); }}
              alReprocesar={() => setGateSel("G1")}
            />
          )}
          {statusGate(etapaSel.code) === "abierto" && !["G3", "G4", "G5", "G6", "G7"].includes(etapaSel.code) && (
            <button
              disabled={ocupado !== null || (etapaSel.code === "G2" && faltantesG2.length > 0)}
              onClick={() => void cerrarGate(etapaSel.code)}
              className="mt-3 rounded bg-[#0d1f33] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#16345a] disabled:opacity-60"
            >
              {ocupado === etapaSel.code ? tx("Cerrando…") : fmt(tx("Cerrar {gate}"), { gate: eg(etapaSel.code) })}
            </button>
          )}
        </div>
      </section>}

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel title={tx("Mis pendientes")}>
          <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label={tx("Filtrar pendientes")}>
            <SmallButton active={scope === "all"} onClick={() => setScope("all")}>{tx("Todos")}</SmallButton>
            <SmallButton active={scope === "mine"} onClick={() => setScope("mine")}>{tx("Míos")}</SmallButton>
          </div>
          {pending.length === 0 && <p className="text-sm">{tx("No hay pendientes en este filtro.")}</p>}
          <ul className="max-h-64 space-y-2 overflow-y-auto pr-1">
            {pending.map((item, index) => (
              <li key={`${item.kind}-${item.expedienteId}-${item.requirementCode ?? index}`} className="flex items-center justify-between gap-3">
                <span className="flex items-start gap-2">
                  <span className="mt-1"><Punto color={item.kind === "observado" ? "#ef4444" : item.kind === "listo_g1" ? "#22c55e" : "#f59e0b"} /></span>
                  <span>
                    <span className="block text-sm font-bold">{item.label}</span>
                    <span className="block text-xs text-slate-600">{item.folio}</span>
                  </span>
                </span>
                <SmallButton onClick={() => irAPendiente(item)}>{tx("Ir")}</SmallButton>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title={tx("Formatos del expediente")}>
          {!g1Cerrado && <p className="mb-2 text-xs font-bold text-slate-700">{fmt(tx("Se generan con los datos capturados al cerrar {gate} (listo para firma)."), { gate: eg("G1") })}</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            {FORMATOS.map((f) => {
              const doc = formato(f.code);
              return (
                <div key={f.code} className="flex items-center justify-between gap-2 rounded bg-[#cfe0f1] px-2 py-1.5">
                  <span>
                    <span className="block text-sm font-bold">{f.code} · {tx(f.nombre)}</span>
                    <span className="flex items-center gap-1 text-xs text-slate-600"><Punto color={doc ? "#22c55e" : "#94a3b8"} />{doc ? fmt(tx("v{n} generado"), { n: doc.version_number }) : tx("Sin generar")}</span>
                  </span>
                  <span className="flex shrink-0 gap-1">
                    {doc && <a href={`/api/documents/${doc.document_id}`} className="rounded bg-[#0d1f33] px-2 py-1 text-xs font-semibold text-white hover:bg-[#16345a]">{tx("Descargar")}</a>}
                    <button
                      disabled={!g1Cerrado || ocupado === f.code}
                      title={g1Cerrado ? undefined : fmt(tx("Disponible al cerrar {gate}"), { gate: eg("G1") })}
                      onClick={() => void generar(f.code)}
                      className="rounded bg-[#5885b1] px-2 py-1 text-xs font-semibold text-white hover:bg-[#3d6a99] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {ocupado === f.code ? "…" : doc ? tx("Regenerar") : tx("Generar")}
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      <div id="requisitos-expediente"><Panel title={tx("Requisitos del expediente")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2" role="group" aria-label={tx("Lista de requisitos")}>
            <SmallButton active={grupo === "R"} onClick={() => { setGrupo("R"); setFiltro("todos"); }}>CFE (R01–R11)</SmallButton>
            <SmallButton active={grupo === "U"} onClick={() => { setGrupo("U"); setFiltro("todos"); }}>UIIE (U01–U17)</SmallButton>
          </div>
          <p className="text-sm font-bold">{fmt(tx("{n} de {m} listos"), { n: listos, m: delGrupo.length })}</p>
        </div>
        <div className="my-2 h-4 overflow-hidden rounded bg-[#0d1f33]" role="progressbar" aria-valuenow={listos} aria-valuemin={0} aria-valuemax={delGrupo.length} aria-label={tx("Requisitos listos")}>
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${delGrupo.length ? (listos / delGrupo.length) * 100 : 0}%` }} />
        </div>
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={tx("Filtrar por estado")}>
          {FILTROS.map((f) => <SmallButton key={f.id} active={filtro === f.id} onClick={() => setFiltro(f.id)}>{tx(f.label)} ({cuenta(f.id)})</SmallButton>)}
        </div>

        {visibles.length === 0 && <p className="text-sm">{tx("No hay requisitos con este estado.")}</p>}
        <ul className="space-y-2">
          {visibles.map((item) => {
            const info = estado(item.status);
            const expandido = abierto === item.requirement_code;
            const editando = form?.code === item.requirement_code ? form : null;
            const ultima = item.versions[0];
            return (
              <li
                key={item.requirement_code}
                ref={(node) => { filas.current[item.requirement_code] = node; }}
                className={`rounded bg-[#cfe0f1] px-3 py-2 transition ${foco === item.requirement_code ? "ring-4 ring-[#10c98a]" : ""}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button className="flex min-w-0 items-center gap-2 text-left" onClick={() => setAbierto(expandido ? null : item.requirement_code)} aria-expanded={expandido}>
                    <Punto color={info.color} />
                    <span className="min-w-0">
                      <span className="block text-sm font-bold">{item.requirement_code} · {item.name}</span>
                      <span className="block text-xs text-slate-600">{tx(info.label)}{ultima ? ` · v${ultima.version_number} ${ultima.original_filename}` : ""}{item.sensible ? ` · ${tx("Sensible")}` : ""}</span>
                    </span>
                  </button>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {item.document_id && <a href={`/api/documents/${item.document_id}`} className="rounded bg-[#0d1f33] px-2 py-1 text-xs font-semibold text-white hover:bg-[#16345a]">{tx("Ver")}</a>}
                    <label className="cursor-pointer rounded bg-[#5885b1] px-2 py-1 text-xs font-semibold text-white hover:bg-[#3d6a99] focus-within:ring-2 focus-within:ring-sky-400">
                      {item.document_id ? tx("Reemplazar") : tx("Subir")}
                      <input type="file" className="sr-only" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" aria-label={fmt(tx("Subir {code}"), { code: item.requirement_code })} disabled={ocupado !== null}
                        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void subir(item.requirement_code, file); }} />
                    </label>
                    <button disabled={ocupado !== null} onClick={() => void revisar(item.requirement_code, "validate")} className="rounded bg-emerald-600 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{tx("Validar")}</button>
                    <button disabled={ocupado !== null} onClick={() => setForm({ code: item.requirement_code, action: "observe", reason: "", visibility: "cliente" })} className="rounded bg-amber-500 px-2 py-1 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-50">{tx("Observar")}</button>
                    <button disabled={ocupado !== null} onClick={() => setForm({ code: item.requirement_code, action: "not_applicable", reason: "", visibility: "cliente" })} className="rounded bg-slate-500 px-2 py-1 text-xs font-semibold text-white hover:bg-slate-600 disabled:opacity-50">{tx("No aplica")}</button>
                    <button onClick={() => setAbierto(expandido ? null : item.requirement_code)} className="px-1 text-sm font-bold" aria-label={expandido ? tx("Ocultar detalles") : tx("Ver detalles")}>{expandido ? "▴" : "▾"}</button>
                  </span>
                </div>

                {editando && (
                  <form
                    className="mt-2 rounded bg-white p-2"
                    onSubmit={(event) => { event.preventDefault(); if (editando.reason.trim()) void revisar(editando.code, editando.action, editando.reason.trim(), editando.visibility); }}
                  >
                    <label className="block text-xs font-bold">
                      {editando.action === "observe" ? tx("¿Qué debe corregirse?") : tx("¿Por qué no aplica?")}
                      <textarea
                        autoFocus
                        required
                        rows={2}
                        value={editando.reason}
                        onChange={(event) => setForm({ ...editando, reason: event.target.value })}
                        className="mt-1 w-full rounded border border-[#1b3d66] px-2 py-1 text-sm font-normal"
                      />
                    </label>
                    {editando.action === "observe" && (
                      <div className="mt-1 flex flex-wrap gap-3 text-xs">
                        <label className="flex items-center gap-1"><input type="radio" checked={editando.visibility === "cliente"} onChange={() => setForm({ ...editando, visibility: "cliente" })} /> {tx("Visible para el cliente")}</label>
                        <label className="flex items-center gap-1"><input type="radio" checked={editando.visibility === "interno_idc"} onChange={() => setForm({ ...editando, visibility: "interno_idc" })} /> {tx("Nota interna IDC")}</label>
                      </div>
                    )}
                    <div className="mt-2 flex gap-2">
                      <button type="submit" disabled={!editando.reason.trim() || ocupado !== null} className="rounded bg-[#0d1f33] px-3 py-1 text-xs font-semibold text-white disabled:opacity-50">{tx("Guardar")}</button>
                      <button type="button" onClick={() => setForm(null)} className="rounded bg-slate-300 px-3 py-1 text-xs font-semibold">{tx("Cancelar")}</button>
                    </div>
                  </form>
                )}

                {expandido && (
                  <div className="mt-2 grid gap-2 border-t border-[#8fb0d1] pt-2 text-xs sm:grid-cols-2">
                    <div>
                      <p><b>Checklist:</b> {item.validaciones}</p>
                      <p className="mt-1"><b>{tx("Integra:")}</b> {item.integra} · <b>{tx("Tipo:")}</b> {item.tipo} · <b>{tx("Sensible:")}</b> {item.sensible ? tx("sí") : "no"}</p>
                      {esPostInstalacion(item.requirement_code) && <p className="mt-1 font-semibold text-sky-900">{fmt(tx("Se carga después de instalar; se exige al cerrar {gate}, no para la cita de firma."), { gate: eg("G3") })}</p>}
                    </div>
                    <div>
                      <p className="font-bold">{tx("Versiones")}</p>
                      {item.versions.length === 0 && <p className="text-slate-600">{tx("Sin documentos cargados.")}</p>}
                      <ul>{item.versions.slice(0, 4).map((version) => <li key={version.id}>v{version.version_number} · {version.original_filename} · {formatoFecha(version.created_at)}</li>)}</ul>
                      {item.observations.length > 0 && <p className="mt-1 font-bold">{tx("Observaciones")}</p>}
                      {item.observations.map((observation, index) => (
                        <p key={index} className={observation.visibility === "cliente" ? "text-red-700" : "text-slate-700"}>
                          {observation.visibility === "cliente" ? tx("Al cliente") : tx("Interna")}: {observation.body}
                        </p>
                      ))}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Panel></div>

      <Panel title={tx("Plantillas Word IDC")}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-700">{tx("DOCX sin macros · máximo 5 MB · versión activa y hash verificable.")}</p>
          <SmallButton active={verHistorial} onClick={() => setVerHistorial(!verHistorial)}>{verHistorial ? tx("Ocultar versiones anteriores") : tx("Ver versiones anteriores")}</SmallButton>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {plantillas.map((plantilla) => (
            <div key={plantilla.code} className="rounded bg-[#cfe0f1] px-2 py-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span>
                  <span className="block text-sm font-bold">{plantilla.code} · {tx(FORMATOS.find((f) => f.code === plantilla.code)?.nombre ?? "")}</span>
                  {plantilla.activa
                    ? <span className="flex items-center gap-1 text-slate-600"><Punto color="#22c55e" /> {fmt(tx("v{n} activa"), { n: plantilla.activa.version })} · <code>{plantilla.activa.sha256.slice(0, 10)}</code></span>
                    : <span className="text-slate-600">{tx("Sin versión activa")}</span>}
                </span>
                {plantilla.activa && <a href={`/api/templates/${plantilla.activa.id}`} className="rounded bg-[#5885b1] px-2 py-1 font-semibold text-white hover:bg-[#3d6a99]">{tx("Descargar")}</a>}
              </div>
              {verHistorial && plantilla.anteriores.map((template) => (
                <p key={template.id} className="mt-1 flex items-center justify-between gap-2 border-t border-[#8fb0d1] pt-1 text-slate-600">
                  <span>{fmt(tx("v{n} inactiva"), { n: template.version })} · <code>{template.sha256.slice(0, 10)}</code></span>
                  <a href={`/api/templates/${template.id}`} className="underline">{tx("Descargar")}</a>
                </p>
              ))}
            </div>
          ))}
        </div>
      </Panel>
    </>
  );
}
