"use client";

import Link from "next/link";
import { useState } from "react";
import PortalInicio, { MetasPrograma, type Aviso } from "./PortalClient";
import { TRAMITE_FV_MT, TRAMITE_FV_MT_LABEL } from "@/lib/etapas";
import { documentosDelCliente, type RequisitoCliente } from "@/lib/portal-cliente";
import { gateActual, semaforoExpediente } from "@/lib/semaforo";
import { Panel } from "@/components/ui";
import { alertaVigenciaOficio } from "@/lib/vigencia-oficio";
import AlertaVigenciaOficioBanner from "@/components/AlertaVigenciaOficio";
import { traducirGateMensaje } from "@/lib/gate-display";
import { formatoFecha } from "@/lib/fechas";
import { AVISO_RESUMEN, AVISO_RESUMEN_EN, AVISO_VERSION } from "@/lib/privacidad";
import OptionalMfaPrompt from "@/components/OptionalMfaPrompt";
import { plazoGate, totalExpediente } from "@/lib/plazos";
import { useT } from "@/components/useT";
import { detalleSemaforo, fmt } from "@/lib/i18n";

type Props = {
  expediente: {
    id: string; folio: string; tramite: string; status: string; created_at?: string;
    privacy_accepted_at: string | null;
    privacy_accepted_version: string | null;
    reproceso_cfe: { fecha: string; mensaje: string; requirementCodes: string[] } | null;
    gates: Array<{ gate_code: string; status: string; inicio_at?: string | null; plazo_dias_habiles?: number | null }>;
    external_events?: Array<{ event_type: string; event_date: string; sequence: number; resultado: string | null; vence_at: string | null }>;
    requirements: Array<{ requirement_code: string; name: string; status: string }>;
  } | null;
  review: RequisitoCliente[];
  plazoConfigurado: number;
  inhabiles: string[];
};

// Inicio del cliente en modo local: mismo diseño que la demo, con datos reales del expediente.
export default function LocalPortal({ expediente, review, plazoConfigurado, inhabiles }: Props) {
  const { t, idioma } = useT();
  const c = t.cliente;
  const [avisoLeido, setAvisoLeido] = useState(false);
  const [aceptandoAviso, setAceptandoAviso] = useState(false);
  const [errorAviso, setErrorAviso] = useState("");
  if (!expediente) return (
    <>
      <Panel title={c.miExpediente}><p className="text-sm">{c.sinExpediente}</p></Panel>
      <MetasPrograma modoDemo={false} plazoConfigurado={plazoConfigurado} />
    </>
  );
  const current = expediente;
  const requiereAviso = current.privacy_accepted_version !== AVISO_VERSION;

  async function aceptarAviso() {
    setErrorAviso("");
    setAceptandoAviso(true);
    try {
      const response = await fetch(`/api/expedientes/${current.id}/privacy`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: AVISO_VERSION }) });
      if (response.ok) {
        window.location.reload();
        return;
      }
      setErrorAviso(traducirGateMensaje(((await response.json().catch(() => ({}))) as { error?: string }).error ?? c.errorAviso));
    } catch {
      setErrorAviso(c.errorConexion);
    } finally {
      setAceptandoAviso(false);
    }
  }

  const { documentos, puedeSubir } = documentosDelCliente(review, expediente.gates);
  const notificaciones: Aviso[] = review
    .filter((item) => item.status === "observado")
    .map((item) => ({
      id: `obs-${item.requirement_code}`,
      titulo: fmt(c.faltaInfo, { nombre: t.requisitos[item.requirement_code as keyof typeof t.requisitos] ?? item.name }),
      archivo: item.observations.find((observation) => observation.visibility === "cliente")?.body ?? item.requirement_code,
      urgente: true,
      href: "/portal/formatos",
    }));
  if (expediente.reproceso_cfe) notificaciones.unshift({ id: "cfe-reproceso", titulo: fmt(c.cfePidio, { fecha: formatoFecha(expediente.reproceso_cfe.fecha) }), archivo: expediente.reproceso_cfe.mensaje, urgente: true, href: "/portal/formatos" });
  const pendientes: Aviso[] = [
    ...(requiereAviso ? [{ id: "aviso", titulo: c.avisoPendienteTitulo, archivo: c.avisoPendienteNota, urgente: true }] : []),
    ...review
      .filter((item) => item.status === "pendiente_firma_presencial")
      .map((item) => ({ id: `firma-${item.requirement_code}`, titulo: fmt(c.firmar, { nombre: t.requisitos[item.requirement_code as keyof typeof t.requisitos] ?? item.name }), archivo: item.requirement_code, urgente: true, href: "/portal/formatos" })),
    ...documentos
      .filter((item) => puedeSubir(item) && ["requerido", "en_captura", "invalidado_por_cambio", "vencido"].includes(item.status))
      .map((item) => ({ id: `doc-${item.requirement_code}`, titulo: fmt(c.subir, { nombre: t.requisitos[item.requirement_code as keyof typeof t.requisitos] ?? item.name }), archivo: item.requirement_code, urgente: false, href: "/portal/formatos" })),
  ];
  const semaforo = semaforoExpediente(expediente.gates, expediente.requirements, new Date(), inhabiles);
  const actualNumber = gateActual(expediente.gates);
  const gateActualData = expediente.gates.find((gate) => gate.gate_code === `G${actualNumber - 1}`);
  const plazoActual = gateActualData ? plazoGate(gateActualData, new Date(), inhabiles) : null;
  const g0 = expediente.gates.find((gate) => gate.gate_code === "G0");
  const avance = totalExpediente(g0?.inicio_at ?? expediente.created_at ?? null, new Date(), plazoConfigurado, inhabiles);
  const responsableTurno = expediente.reproceso_cfe
    ? c.turnoCliente
    : actualNumber >= 4 && actualNumber <= 5
      ? "CFE"
      : actualNumber === 7
        ? "UIIE"
        : "IDC";
  const tramite = expediente.tramite === TRAMITE_FV_MT ? (idioma === "en" ? c.tramiteFv : TRAMITE_FV_MT_LABEL) : expediente.tramite;
  const alerta = alertaVigenciaOficio(expediente.gates, expediente.external_events ?? []);
  const extra = (
    <>
      <OptionalMfaPrompt />
      {alerta && <AlertaVigenciaOficioBanner alerta={alerta} />}
      {requiereAviso && (
        <section className="space-y-3 rounded border border-amber-500 bg-amber-50 p-3 text-sm text-[#0d1f33]" aria-labelledby="privacy-consent-title">
          <div>
            <h2 id="privacy-consent-title" className="font-bold">{fmt(c.avisoTitulo, { version: AVISO_VERSION })}</h2>
            {current.privacy_accepted_at
              ? <p className="mt-1">{c.avisoNueva}</p>
              : <p className="mt-1">{c.avisoLee}</p>}
          </div>
          {idioma === "en" && <p className="font-semibold">{c.avisoRevisionLegal}</p>}
          <ul className="list-disc space-y-1 pl-5" lang={idioma === "en" ? "en" : "es"}>
            {(idioma === "en" ? AVISO_RESUMEN_EN : AVISO_RESUMEN).map((line) => <li key={line}>{line}</li>)}
          </ul>
          <Link href="/privacidad" className="inline-block font-semibold underline">{c.avisoLeer}</Link>
          <label className="flex items-start gap-2 font-semibold">
            <input type="checkbox" checked={avisoLeido} onChange={(event) => setAvisoLeido(event.target.checked)} className="mt-1 h-4 w-4 shrink-0" />
            <span>{fmt(c.avisoLei, { version: AVISO_VERSION })}</span>
          </label>
          {errorAviso && <p role="alert" className="font-semibold text-red-700">{errorAviso}</p>}
          <button type="button" disabled={!avisoLeido || aceptandoAviso} onClick={() => void aceptarAviso()} className="rounded bg-[#0d1f33] px-3 py-1.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{c.aceptar}</button>
        </section>
      )}
    </>
  );

  return (
    <PortalInicio
      folio={expediente.folio}
      tramite={tramite}
      notificaciones={notificaciones}
      pendientes={pendientes}
      procesos={[{
        id: "fv",
        nombre: c.nombreProceso,
        archivo: expediente.folio,
        estatus: semaforo.estatus,
        detalle: detalleSemaforo(semaforo.detalle, idioma),
        gate: actualNumber,
        fechaObjetivo: plazoActual?.vence ? formatoFecha(plazoActual.vence) : null,
        avanceTotal: fmt(c.diaNDeM, { n: avance.transcurridos, m: avance.dias }),
        responsableTurno,
      }]}
      modoDemo={false}
      plazoConfigurado={plazoConfigurado}
      extra={extra}
    />
  );
}
