"use client";

import { useEffect, useMemo, useState } from "react";
import { MessageBox, Panel, SmallButton } from "@/components/ui";
import { ETAPAS } from "@/lib/etapas";
import { useT } from "@/components/useT";
import { fmt, formatoFechaCorta, gateTexto } from "@/lib/i18n";

type Plazo = { gate_code: string; dias_habiles: number; motivo?: string };
type DiaInhabil = { fecha: string; motivo: string | null };

const PROPUESTOS: Plazo[] = [
  { gate_code: "G0", dias_habiles: 1 },
  { gate_code: "G1", dias_habiles: 5 },
  { gate_code: "G2", dias_habiles: 2 },
  { gate_code: "G3", dias_habiles: 2 },
  { gate_code: "G4", dias_habiles: 6 },
  { gate_code: "G5", dias_habiles: 2 },
  { gate_code: "G6", dias_habiles: 2 },
  { gate_code: "G7", dias_habiles: 2 },
];

export default function PlazosGateConfig({ modoDemo }: { modoDemo: boolean }) {
  const { t, idioma } = useT();
  const a = t.admin;
  const [plazos, setPlazos] = useState<Plazo[]>(PROPUESTOS);
  const [inhabiles, setInhabiles] = useState<DiaInhabil[]>([]);
  const [codigo, setCodigo] = useState("");
  const [fecha, setFecha] = useState("");
  const [motivoInhabil, setMotivoInhabil] = useState("");
  const [mensaje, setMensaje] = useState<{ ok: boolean; text: string } | null>(null);
  const total = useMemo(() => plazos.reduce((sum, item) => sum + (Number.isFinite(item.dias_habiles) ? item.dias_habiles : 0), 0), [plazos]);
  const supera = total > 22;

  useEffect(() => {
    if (modoDemo) return;
    void fetch("/api/admin/plazos").then(async (response) => {
      if (!response.ok) return;
      const body = await response.json() as { plazos?: Plazo[]; inhabiles?: DiaInhabil[] };
      if (body.plazos?.length === 8) setPlazos(body.plazos);
      if (Array.isArray(body.inhabiles)) setInhabiles(body.inhabiles);
    });
  }, [modoDemo]);

  async function guardarPlazos() {
    setMensaje(null);
    const response = await fetch("/api/admin/plazos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "plazos", plazos, oneAuthCode: codigo }),
    });
    const body = await response.json().catch(() => ({})) as { error?: string };
    setMensaje(response.ok ? { ok: true, text: a["Plazos actualizados."] } : { ok: false, text: body.error ?? a["No fue posible guardar."] });
  }

  async function agregarInhabil() {
    setMensaje(null);
    const response = await fetch("/api/admin/plazos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "agregar_inhabil", fecha, motivo: motivoInhabil, oneAuthCode: codigo }),
    });
    const body = await response.json().catch(() => ({})) as { error?: string };
    if (response.ok) {
      setInhabiles((current) => [...current, { fecha, motivo: motivoInhabil }].sort((a, b) => a.fecha.localeCompare(b.fecha)));
      setFecha("");
      setMotivoInhabil("");
      setMensaje({ ok: true, text: a["Día inhábil agregado."] });
    } else setMensaje({ ok: false, text: body.error ?? a["No fue posible agregar el día."] });
  }

  async function quitarInhabil(fechaQuitar: string) {
    setMensaje(null);
    const response = await fetch("/api/admin/plazos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "quitar_inhabil", fecha: fechaQuitar, oneAuthCode: codigo }),
    });
    if (response.ok) setInhabiles((current) => current.filter((item) => item.fecha !== fechaQuitar));
  }

  return (
    <div className="space-y-4">
      <Panel title={a["Plazos por Gate"]}>
        <p className="mb-3 text-xs text-slate-700">{a["Los cambios aplican a los Gates que aún no empiezan; los que están en curso conservan su plazo."]}</p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead><tr><th className="py-1">{a["Gate y etapa"]}</th><th>{a["Días hábiles"]}</th><th>{a["Motivo del cambio"]}</th></tr></thead>
            <tbody>
              {ETAPAS.map((etapa, index) => {
                const item = plazos[index];
                return (
                  <tr key={etapa.code} className="border-t border-slate-300">
                    <td className="py-2 pr-3"><b>{gateTexto(`Gate ${index + 1} · ${etapa.nombre}`, idioma)}</b></td>
                    <td className="py-2 pr-3">
                      <input
                        aria-label={fmt(a["Días hábiles Gate {n}"], { n: index + 1 })}
                        type="number" min={1} max={20}
                        value={item.dias_habiles}
                        disabled={modoDemo}
                        onChange={(event) => setPlazos((current) => current.map((value, valueIndex) => valueIndex === index
                          ? { ...value, dias_habiles: Number(event.target.value) }
                          : value))}
                        className="w-20 rounded border border-slate-400 bg-white px-2 py-1"
                      />
                    </td>
                    <td className="py-2">
                      <input
                        aria-label={fmt(a["Motivo Gate {n}"], { n: index + 1 })}
                        value={item.motivo ?? ""}
                        disabled={modoDemo}
                        onChange={(event) => setPlazos((current) => current.map((value, valueIndex) => valueIndex === index
                          ? { ...value, motivo: event.target.value }
                          : value))}
                        className="w-full min-w-48 rounded border border-slate-400 bg-white px-2 py-1"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className={`mt-3 text-sm font-bold ${supera ? "text-red-700" : ""}`}>
          {fmt(a["Total: {total} de 22 días hábiles ({semanas} semanas)"], { total, semanas: (total / 5).toFixed(1) })}
        </p>
        {supera && <p className="mt-1 text-xs font-bold text-red-700">{a["Supera la meta de 4.5 semanas"]}</p>}
        {!modoDemo && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input value={codigo} onChange={(event) => setCodigo(event.target.value)} inputMode="numeric" maxLength={6}
              aria-label={a["Código OneAuth"]} placeholder={a["Código MFA"]} className="w-28 rounded border border-slate-400 bg-white px-2 py-1 text-sm" />
            <SmallButton onClick={() => void guardarPlazos()} disabled={supera}>{a["Guardar"]}</SmallButton>
          </div>
        )}
        {mensaje && <div className="mt-2"><MessageBox tone={mensaje.ok ? "success" : "error"}>{mensaje.text}</MessageBox></div>}
      </Panel>

      <Panel title={a["Días inhábiles"]}>
        <div className="space-y-2 text-sm">
          {inhabiles.length === 0 && <p>{a["No hay días inhábiles adicionales registrados."]}</p>}
          {inhabiles.map((item) => (
            <div key={item.fecha} className="flex items-center justify-between gap-3 rounded border border-slate-300 bg-white px-2 py-1">
              <span><b>{formatoFechaCorta(item.fecha, idioma)}</b>{item.motivo ? ` · ${item.motivo}` : ""}</span>
              {!modoDemo && <SmallButton onClick={() => void quitarInhabil(item.fecha)}>{a["Quitar"]}</SmallButton>}
            </div>
          ))}
          {!modoDemo && (
            <div className="flex flex-wrap items-end gap-2 pt-2">
              <label className="text-xs">{a["Fecha"]}<input type="date" value={fecha} onChange={(event) => setFecha(event.target.value)} className="block rounded border border-slate-400 bg-white px-2 py-1" /></label>
              <label className="text-xs">{a["Motivo"]}<input value={motivoInhabil} onChange={(event) => setMotivoInhabil(event.target.value)} className="block min-w-64 rounded border border-slate-400 bg-white px-2 py-1" /></label>
              <SmallButton onClick={() => void agregarInhabil()} disabled={!fecha || !motivoInhabil.trim()}>{a["Agregar"]}</SmallButton>
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}
