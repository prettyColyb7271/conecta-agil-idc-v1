"use client";

import { useEffect, useState } from "react";
import { Panel } from "@/components/ui";
import { TRAMITE_FV_MT, TRAMITE_FV_MT_LABEL } from "@/lib/etapas";
import { etiquetaGate } from "@/lib/gate-display";
import { useT } from "@/components/useT";
import { fmt, gateTexto } from "@/lib/i18n";

type Option = { id: string; display_name: string; email: string };
type Expediente = {
  id: string; folio: string; tramite: string; nivel_tension: string; status: string;
  cliente_nombre: string; gestor_nombre: string | null; gestor_id: string | null;
  gates: Array<{ gate_code: string; status: string }>;
  assignments: Array<{ display_name: string; assignment_type: string; starts_at: string; ends_at: string | null }>;
};

const inputCls = "w-full rounded border border-[#1b3d66] bg-white px-3 py-2 text-sm text-[#0d1f33]";

export default function AltaProyecto() {
  const { t, idioma } = useT();
  const [clients, setClients] = useState<Option[]>([]);
  const [responsables, setResponsables] = useState<Option[]>([]);
  const [expedientes, setExpedientes] = useState<Expediente[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/expedientes");
    const body = await response.json();
    if (!response.ok) { setError(body.error ?? t.gestor.altaErrorConsultar); return; }
    setExpedientes(body.expedientes);
    setClients(body.options?.clients ?? []);
    setResponsables(body.options?.responsables ?? []);
  }
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function create(form: HTMLFormElement) {
    const values = new FormData(form);
    setError(""); setMessage("");
    const response = await fetch("/api/expedientes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        clienteId: values.get("clienteId"),
        tramite: TRAMITE_FV_MT,
        nivelTension: "MT",
        habilitado: values.get("habilitado") === "on",
        responsableId: values.get("responsableId") || undefined,
      }),
    });
    const body = await response.json();
    if (!response.ok) { setError(body.error ?? t.gestor.altaErrorCrear); return; }
    form.reset(); setMessage(fmt(t.gestor.altaCreado, { folio: body.expediente.folio })); await load();
  }

  async function assign(id: string, responsableId: string) {
    setError(""); setMessage("");
    const response = await fetch(`/api/expedientes/${id}`, {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "assign", responsableId }),
    });
    const body = await response.json();
    if (!response.ok) setError(body.error ?? t.gestor.altaErrorReasignar);
    else { setMessage(t.gestor.altaResponsableActualizado); await load(); }
  }

  return (
    <div className="space-y-3">
      <Panel title={t.gestor.altaTitulo}>
        <form className="mx-auto max-w-2xl space-y-3" onSubmit={(event) => { event.preventDefault(); void create(event.currentTarget); }}>
          <select name="clienteId" className={inputCls} required defaultValue=""><option value="" disabled>{t.gestor.altaSeleccionaCliente}</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.display_name} — {c.email}</option>)}</select>
          <label className="block text-xs font-bold text-[#0d1f33]">{t.gestor.altaTipoTramite}<select name="tramite" className={inputCls} defaultValue={TRAMITE_FV_MT}><option value={TRAMITE_FV_MT}>{idioma === "en" ? t.gestor.altaTipoFvMt : TRAMITE_FV_MT_LABEL}</option></select></label>
          <select name="responsableId" className={inputCls} defaultValue=""><option value="">{t.gestor.altaSinResponsable}</option>{responsables.map((g) => <option key={g.id} value={g.id}>{g.display_name}</option>)}</select>
          <label className="flex items-center gap-2 text-sm text-[#0d1f33]"><input name="habilitado" type="checkbox" defaultChecked /> {t.gestor.altaHabilitado}</label>
          <button className="rounded bg-[#0d1f33] px-5 py-2 text-sm font-semibold text-white">{t.gestor.altaCrear}</button>
        </form>
        {message && <p role="status" className="mt-3 text-sm font-bold text-emerald-800">{message}</p>}
        {error && <p role="alert" className="mt-3 text-sm font-bold text-red-700">{error}</p>}
      </Panel>
      <Panel title={t.gestor.expedientes}>
        {expedientes.length === 0 ? <p className="text-sm">{t.gestor.altaSinExpedientes}</p> : <div className="space-y-3">{expedientes.map((e) => (
          <article key={e.id} className="rounded border border-[#8da9c5] bg-white p-3 text-sm text-[#0d1f33]">
            <div className="flex flex-wrap justify-between gap-2"><b>{e.folio}</b><span>{e.tramite === TRAMITE_FV_MT ? t.gestor.altaTipoFvMt : e.tramite} · {e.status === "activo" ? t.gestor.altaActivo : e.status}</span></div>
            <p>{t.gestor.altaCliente} {e.cliente_nombre} · {t.gestor.altaResponsable} {e.gestor_nombre ?? t.gestor.altaSinAsignar}</p>
            <p>{t.gestor.altaEtapa} {(() => { const code = e.gates.find((g) => g.status === "abierto")?.gate_code ?? e.gates.find((g) => g.status === "pendiente")?.gate_code; return code ? gateTexto(etiquetaGate(code), idioma) : "—"; })()}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2"><select className={inputCls} value={e.gestor_id ?? ""} onChange={(event) => { if (event.target.value) void assign(e.id, event.target.value); }}><option value="">{t.gestor.altaReasignar}</option>{responsables.map((g) => <option key={g.id} value={g.id}>{g.display_name}</option>)}</select></div>
            <details className="mt-2"><summary className="cursor-pointer font-semibold">{t.gestor.altaHistorial}</summary>{e.assignments.map((a, index) => <p key={`${a.display_name}-${index}`} className="text-xs">{a.assignment_type === "coordinador_idc" ? t.gestor.altaResponsable : a.assignment_type}: {a.display_name} · {a.ends_at ? fmt(t.gestor.altaHasta, { fecha: a.ends_at }) : t.gestor.altaVigente}</p>)}</details>
          </article>
        ))}</div>}
      </Panel>
    </div>
  );
}
