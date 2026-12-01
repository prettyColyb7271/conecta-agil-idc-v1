"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Dot, Panel } from "@/components/ui";
import CapturaDatos from "@/components/portal/CapturaDatos";
import { LISTOS, documentosDelCliente, type RequisitoCliente } from "@/lib/portal-cliente";
import ReprocesoCfe from "@/components/ReprocesoCfe";
import { traducirGateMensaje } from "@/lib/gate-display";
import { useT } from "@/components/useT";
import { fmt } from "@/lib/i18n";

// TODO: reemplazar por el portal de trámites que indique IDC
const CFE_PORTAL_URL = "https://www.cfe.mx";
const MAX_MB = 20;

type Props = {
  expediente: { id: string; folio: string; data_json: string; gates: Array<{ gate_code: string; status: string }>; reproceso_cfe: { fecha: string; mensaje: string; requirementCodes: string[] } | null } | null;
  review: RequisitoCliente[];
  formats: Array<{ document_id: string; document_type: string; status: string; version_id: string; version_number: number; original_filename: string }>;
};

// Formatos que el cliente revisa y firma; los prepara IDC con los datos capturados.
const FORMATOS = [
  { code: "F-01", requisito: "R01", nombre: "f01" },
  { code: "F-02", requisito: "R07", nombre: "f02" },
  { code: "F-03", requisito: "U15", nombre: "f03" },
];
const FIRMADO = ["escaneo_verificado_idc", "ingresado_con_acuse"];

// Formatos CFE del cliente en modo local: mismo diseño que la demo, con carga real de documentos.
export default function LocalDocumentos({ expediente, review, formats }: Props) {
  const router = useRouter();
  const { t } = useT();
  const d0 = t.documentos;
  const nombreReq = (item: RequisitoCliente) => t.requisitos[item.requirement_code as keyof typeof t.requisitos] ?? item.name;
  const [cargando, setCargando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; text: string } | null>(null);
  if (!expediente) return <Panel title={d0.formatosCfe}><p className="text-sm">{t.cliente.sinExpediente}</p></Panel>;
  const current = expediente;

  const { documentos, puedeSubir, reutilizados } = documentosDelCliente(review, expediente.gates);
  const subidos = documentos.filter((item) => !["requerido", "en_captura", "invalidado_por_cambio", "vencido"].includes(item.status)).length;
  const pct = documentos.length ? Math.round((subidos / documentos.length) * 100) : 0;

  async function subir(item: RequisitoCliente, file: File) {
    setAviso(null);
    if (file.size > MAX_MB * 1024 * 1024) { setAviso({ ok: false, text: fmt(d0.pesaMas, { archivo: file.name, mb: MAX_MB }) }); return; }
    setCargando(item.requirement_code);
    try {
      const form = new FormData();
      form.set("requirementCode", item.requirement_code);
      form.set("file", file);
      const response = await fetch(`/api/expedientes/${current.id}/documents`, { method: "POST", body: form });
      const body = await response.json().catch(() => ({})) as { error?: string };
      setAviso(response.ok ? { ok: true, text: fmt(d0.recibido, { nombre: nombreReq(item) }) } : { ok: false, text: traducirGateMensaje(body.error ?? d0.errorSubir) });
      if (response.ok) router.refresh();
    } catch {
      setAviso({ ok: false, text: t.cliente.errorConexion });
    } finally {
      setCargando(null);
    }
  }

  const ultimoFormato = (code: string) => formats.find((format) => format.document_type.includes(code));
  const estadoRequisito = (code: string) => review.find((item) => item.requirement_code === code)?.status;

  return (
    <>
      <Panel title={d0.tramitesCfe}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm">
            <b>{d0.portalCfe}</b>
            <span className="block text-xs text-slate-600">{d0.portalCfeNota}</span>
          </p>
          <a href={CFE_PORTAL_URL} target="_blank" rel="noopener noreferrer" className="rounded bg-[#5885b1] px-3 py-1 text-xs font-semibold text-white hover:bg-[#3d6a99]">{t.cliente.ir}</a>
        </div>
      </Panel>

      <Panel title={d0.tramiteFv}>
        {expediente.reproceso_cfe && <ReprocesoCfe reproceso={expediente.reproceso_cfe} requirements={review} gestor={false} ocupado={cargando !== null} subir={(item, file) => { const requisito = review.find((r) => r.requirement_code === item.requirement_code); if (requisito) void subir(requisito, file); }} />}
        <p className="text-sm font-bold">{fmt(d0.subidos, { n: subidos, m: documentos.length })}</p>
        <div className="my-2 h-4 overflow-hidden rounded bg-[#0d1f33]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={d0.subidosEtiqueta}>
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[480px] space-y-2 text-sm">
            <div className="grid grid-cols-[2fr_1fr_auto] gap-3 text-xs font-bold">
              <span>{d0.documento}</span><span>{d0.estado}</span><span className="w-24 text-center">{d0.accion}</span>
            </div>
            {documentos.map((d) => {
              const observacion = d.status === "observado" ? d.observations.find((observation) => observation.visibility === "cliente")?.body : undefined;
              const vacio = ["requerido", "en_captura", "invalidado_por_cambio", "vencido"].includes(d.status);
              return (
                <div key={d.requirement_code} className="grid grid-cols-[2fr_1fr_auto] items-center gap-3">
                  <span>
                    <span className="block font-bold">{nombreReq(d)}</span>
                    <span className="block text-xs text-slate-600">{d.requirement_code} · {d.validaciones}</span>
                    {observacion && <span className="block text-xs font-bold text-red-700">{fmt(d0.observacion, { texto: observacion })}</span>}
                  </span>
                  <span className={`font-bold ${d.status === "observado" ? "text-red-700" : ""}`}>{(t.estadoDocumento as Record<string, string>)[d.status] ?? d.status}</span>
                  {puedeSubir(d) ? (
                    <label className={`w-24 cursor-pointer rounded px-3 py-1 text-center text-xs font-semibold text-white focus-within:ring-2 focus-within:ring-sky-400 ${cargando === d.requirement_code ? "bg-slate-400" : "bg-[#5885b1] hover:bg-[#3d6a99]"}`}>
                      {cargando === d.requirement_code ? d0.subiendo : vacio ? d0.subir : d0.reemplazar}
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                        className="sr-only"
                        disabled={cargando !== null}
                        aria-label={fmt(d0.subirNombre, { nombre: nombreReq(d) })}
                        onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void subir(d, file); }}
                      />
                    </label>
                  ) : (
                    <span className="w-24 text-center text-xs text-slate-600">{LISTOS.includes(d.status) ? d0.listo : d0.enRevision}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {aviso && <p role={aviso.ok ? "status" : "alert"} className={`mt-2 text-sm font-bold ${aviso.ok ? "text-emerald-800" : "text-red-700"}`}>{aviso.text}</p>}
        <p className="mt-2 text-xs text-slate-600">
          {reutilizados > 0 && <>{fmt(d0.reutilizados, { n: reutilizados })} </>}
          {fmt(d0.permitidos, { mb: MAX_MB })}
        </p>
      </Panel>

      <Panel title={d0.formatoTitulo}>
        <div className="space-y-2 text-sm">
          <div className="grid grid-cols-[2fr_1fr_auto] gap-3 text-xs font-bold">
            <span>{d0.formato}</span><span>{d0.completado}</span><span className="w-24 text-center">{d0.accion}</span>
          </div>
          {FORMATOS.map((f) => {
            const generado = ultimoFormato(f.code);
            const estado = estadoRequisito(f.requisito);
            const firmado = FIRMADO.includes(estado ?? "");
            const enRevision = estado === "escaneo_recibido";
            return (
              <div key={f.code} className="grid grid-cols-[2fr_1fr_auto] items-center gap-3">
                <span>
                  <span className="block font-bold">{d0[f.nombre as "f01" | "f02" | "f03"]}</span>
                  <span className="block text-xs text-slate-600">{generado ? generado.original_filename : fmt(d0.preparaIdc, { codigo: f.code })}</span>
                </span>
                <span className="flex items-center gap-2 font-bold">
                  <Dot tipo={firmado ? "entiempo" : generado || enRevision ? "riesgo" : "atrasado"} />
                  {firmado ? d0.firmado : enRevision ? d0.firmaRevision : generado ? d0.listoFirmar : d0.no}
                </span>
                <span className="w-24 text-center">
                  {generado
                    ? <a href={`/api/documents/${generado.document_id}`} className="inline-block rounded bg-[#5885b1] px-3 py-1 text-xs font-semibold text-white hover:bg-[#3d6a99]">{d0.descargar}</a>
                    : <span className="text-xs text-slate-600">{d0.pendiente}</span>}
                </span>
              </div>
            );
          })}
        </div>
      </Panel>

      <CapturaDatos expedienteId={expediente.id} dataJson={expediente.data_json} />
    </>
  );
}
