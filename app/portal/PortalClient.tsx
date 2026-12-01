"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Dot, MetaCard, Panel, SectionTitle, SmallButton } from "@/components/ui";
import { GATES, expediente as expedienteDemo, notificaciones as notificacionesDemo, pendientes as pendientesDemo, procesos as procesosDemo, type Estatus } from "@/data/mock";
import { ETAPAS } from "@/lib/etapas";
import { metas } from "@/lib/metas";
import { useT } from "@/components/useT";
import { fmt } from "@/lib/i18n";

export type Aviso = { id: string; titulo: string; archivo: string; urgente: boolean; hora?: string; href?: string };
export type Proceso = { id: string; nombre: string; archivo: string; estatus: Estatus; detalle: string; gate: number; fechaObjetivo?: string | null; avanceTotal?: string; responsableTurno?: string };

type Props = {
  folio?: string;
  tramite?: string;
  notificaciones?: Aviso[];
  pendientes?: Aviso[];
  procesos?: Proceso[];
  modoDemo?: boolean;
  plazoConfigurado?: number;
  // Contenido extra bajo el encabezado (por ejemplo, el aviso de privacidad en modo local).
  extra?: ReactNode;
};

export function MetasPrograma({ modoDemo, plazoConfigurado = 22 }: { modoDemo: boolean; plazoConfigurado?: number }) {
  const { t } = useT();
  const c = t.cliente;
  const titulos: Record<string, string> = { "Semanas a energización": c.metaSemanas, "Aceptación al primer ingreso": c.metaAceptacion, "Consulta de estatus": c.metaConsulta };
  const hoyTraducido: Record<string, string> = { "1 día": c.metaConsultaHoy };
  return (
    <div className="space-y-2">
      <SectionTitle>{c.metasTitulo}</SectionTitle>
      <div className="grid gap-3 sm:grid-cols-3">
        {metas.slice(0, 3).map((meta) => <MetaCard key={meta.titulo} {...meta} titulo={titulos[meta.titulo] ?? meta.titulo} hoy={hoyTraducido[meta.hoy] ?? meta.hoy} leyenda={c.metaLeyenda} />)}
      </div>
      <p className="text-xs font-semibold text-slate-700">{fmt(c.plazoConfigurado, { semanas: (plazoConfigurado / 5).toFixed(1), dias: plazoConfigurado })}</p>
      {!modoDemo && <p className="text-xs text-[#0d1f33]">{c.metasAviso}</p>}
    </div>
  );
}

export default function PortalInicio({
  folio = expedienteDemo.folio,
  tramite = expedienteDemo.tramite,
  notificaciones = notificacionesDemo,
  pendientes = pendientesDemo,
  procesos = procesosDemo,
  modoDemo = true,
  plazoConfigurado = 22,
  extra,
}: Props) {
  const router = useRouter();
  const { t } = useT();
  const c = t.cliente;
  const estatusLabel: Record<Estatus, string> = { atrasado: t.semaforo.atrasado, riesgo: t.semaforo.conRiesgo, entiempo: t.semaforo.enTiempo };
  const [hechos, setHechos] = useState<string[]>([]);
  const [sel, setSel] = useState<string>(procesos[0]?.id ?? "");
  const proceso = procesos.find((p) => p.id === sel);
  const ir = (href?: string) => { if (href) router.push(href); };

  return (
    <>
      {/* Expediente + indicadores */}
      <div className="grid gap-3 lg:grid-cols-[minmax(220px,1fr)_3fr]">
        <Panel title={c.miExpediente}>
          <p className="text-sm"><b>{c.folio}</b> {folio}</p>
          <p className="mt-2 text-sm"><b>{c.tipoTramite}</b></p>
          <p className="text-sm">{tramite}</p>
        </Panel>

        <MetasPrograma modoDemo={modoDemo} plazoConfigurado={plazoConfigurado} />
      </div>

      {extra}

      <Panel title={c.notificaciones}>
        {notificaciones.length === 0 && <p className="text-sm">{c.sinNotificaciones}</p>}
        <div className="space-y-2">
          {notificaciones.map((n) => (
            <div key={n.id} className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold">{n.titulo}</p>
                <p className="text-xs text-slate-500">{n.archivo}</p>
              </div>
              <div className="flex items-center gap-3">
                {n.urgente && <span className="flex items-center gap-1 text-xs font-bold"><Dot tipo="urgente" /> {c.urgente}</span>}
                <SmallButton onClick={() => ir(n.href)}>{c.ir}</SmallButton>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title={c.pendientes}>
        {pendientes.length === 0 && <p className="text-sm">{c.sinPendientes}</p>}
        <div className="space-y-2">
          {pendientes.map((p) => {
            const hecho = hechos.includes(p.id);
            return (
              <label key={p.id} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={hecho}
                    onChange={() => setHechos(hecho ? hechos.filter((x) => x !== p.id) : [...hechos, p.id])}
                    className="h-4 w-4"
                  />
                  <span>
                    <span className={`block text-sm font-bold ${hecho ? "line-through opacity-60" : ""}`}>{p.titulo}</span>
                    <span className="block text-xs text-slate-500">{p.archivo}</span>
                  </span>
                </span>
                <span className="flex items-center gap-3 text-xs font-bold">
                  {p.urgente && <span className="flex items-center gap-1"><Dot tipo="urgente" /> {c.urgente}</span>}
                  {p.hora && <span className="font-normal text-slate-500">{p.hora}</span>}
                  <SmallButton onClick={() => ir(p.href)}>{c.ir}</SmallButton>
                </span>
              </label>
            );
          })}
        </div>
      </Panel>

      <Panel title={c.procesos}>
        <div className="overflow-x-auto">
          <div className="min-w-[560px] space-y-2 text-sm">
            <div className="grid grid-cols-[2fr_1.2fr_1fr_auto] gap-3 text-xs font-bold">
              <span>{c.procesos}</span><span>{c.estatus}</span><span>{c.etapa}</span><span>{c.avance}</span>
            </div>
            {procesos.map((p) => (
              <div key={p.id} className="grid grid-cols-[2fr_1.2fr_1fr_auto] items-center gap-3">
                <span>
                  <span className="block font-bold">{p.nombre}</span>
                  <span className="block text-xs text-slate-500">{p.archivo}</span>
                </span>
                <span className="flex items-center gap-2">
                  <Dot tipo={p.estatus} />
                  <span>
                    <span className="block font-bold">{estatusLabel[p.estatus]}</span>
                    <span className="block text-xs text-slate-500">{p.detalle}</span>
                  </span>
                </span>
                <span className="font-bold">{fmt(c.gate, { n: p.gate })} · {t.gates[`G${p.gate - 1}` as keyof typeof t.gates] ?? ETAPAS[p.gate - 1]?.nombre ?? c.etapa}</span>
                {(p.fechaObjetivo || modoDemo) && <span className="block text-xs">{fmt(c.fechaObjetivo, { fecha: p.fechaObjetivo ?? "04/12/2026" })}</span>}
                {(p.avanceTotal || modoDemo) && <span className="block text-xs font-bold">{p.avanceTotal ?? fmt(c.diaNDeM, { n: 9, m: 22 })}</span>}
                {p.estatus === "atrasado" && p.responsableTurno && <span className="block text-xs font-bold text-red-700">{fmt(c.leToca, { quien: p.responsableTurno })}</span>}
                <SmallButton active={sel === p.id} onClick={() => setSel(p.id)}>{c.masDetalles}</SmallButton>
              </div>
            ))}
          </div>
        </div>
      </Panel>

      {/* Línea de gates del proceso seleccionado */}
      {proceso && (
        <section aria-label={fmt(c.etapasDe, { nombre: proceso.nombre })} className="rounded-sm bg-[#cfe0f1] px-3 py-4 text-[#0d1f33]">
          <p className="mb-3 text-center text-xs font-bold">{proceso.nombre}</p>
          <div className="relative mx-auto max-w-4xl">
            <div className="absolute left-[6%] right-[6%] top-6 hidden h-1.5 bg-[#0d1f33] sm:block" aria-hidden />
            <ol className="relative grid grid-cols-4 gap-y-3 text-center sm:grid-cols-8">
              {GATES.map((g) => (
                <li key={g.n} className="flex flex-col items-center">
                  <span
                    className={`h-12 w-12 rounded-full border-4 border-[#0d1f33] ${g.n <= proceso.gate ? "bg-[#5885b1]" : "bg-[#b6cde3]"}`}
                    aria-label={g.n <= proceso.gate ? c.etapaAlcanzada : c.etapaPendiente}
                  />
                  <span className="mt-1 text-xs font-bold">{fmt(c.gate, { n: g.n })}</span>
                  <span className="text-[11px] leading-tight">{t.gates[`G${g.n - 1}` as keyof typeof t.gates] ?? g.nombre}</span>
                  {g.n === proceso.gate && <span className="mt-1 text-[10px] leading-tight">{fmt(c.fechaObjetivo, { fecha: proceso.fechaObjetivo ?? "04/12/2026" })}</span>}
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
    </>
  );
}
