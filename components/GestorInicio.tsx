"use client";

import { useState } from "react";
import { Dot, ESTATUS_LABEL, KpiCard, MetaCard, Panel, SmallButton } from "@/components/ui";
import type { Estatus } from "@/data/mock";
import { ETAPAS } from "@/lib/etapas";
import type { AlertaVigenciaOficio } from "@/lib/vigencia-oficio";
import AlertaVigenciaOficioBanner from "@/components/AlertaVigenciaOficio";
import GraficaBarras from "@/components/GraficaBarras";
import { metas } from "@/lib/metas";
import type { MesIndicadores } from "@/lib/indicadores-mensuales";

export type ProyectoTablero = { folio: string; proyecto: string; cliente: string; tramite: string; estatus: Estatus; gate: number; alertaVigencia?: AlertaVigenciaOficio | null };
export type PendienteTablero = { id: string; titulo: string; folio: string; urgente: boolean; vencido?: boolean; diasRestantes?: number };
type Indicadores = {
  totalExpedientes: number;
  porGate: Array<{ gate: number; nombre: string; total: number }>;
  semaforo: Record<Estatus, number>;
  diasAcuse: number | null;
  diasAlta: number | null;
  rechazosPrimera: number;
  mensuales: { meses: MesIndicadores[]; yearActual: number; mesActual: number };
};
type DatosDemo = {
  tendencia: Array<{ semana: string; entiempo: number; riesgo: number; atrasado: number }>;
};

const FILTROS: { id: "todos" | Estatus; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "atrasado", label: "Atrasados" },
  { id: "riesgo", label: "Con riesgo" },
  { id: "entiempo", label: "En tiempo" },
];

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const SERIES_REALES = [
  { key: "registrados", label: "Registrados", color: "#2563eb" },
  { key: "cerrados", label: "Cerrados", color: "#10b981" },
  { key: "incompletos", label: "Incompletos CFE", color: "#f59e0b" },
];
const SERIES_DEMO = [
  { key: "entiempo", label: "En tiempo", color: "#22c55e" },
  { key: "riesgo", label: "Con riesgo", color: "#fbbf24" },
  { key: "atrasado", label: "Atrasados", color: "#ef4444" },
];

function GraficaMensual({ datos }: { datos: Indicadores["mensuales"] }) {
  const [year, setYear] = useState(datos.yearActual);
  const [destino, setDestino] = useState(`${datos.yearActual}-${datos.mesActual}`);
  const years = [...new Set(datos.meses.map((mes) => mes.year))];
  const grupos = years.map((ano) => ({
    id: String(ano),
    label: String(ano),
    barras: datos.meses.filter((mes) => mes.year === ano).map((mes) => ({
      id: `${mes.year}-${mes.month}`,
      label: MESES[mes.month - 1],
      descripcion: `${MESES[mes.month - 1]} ${mes.year}: ${mes.registrados} registrados, ${mes.cerrados} cerrados, ${mes.incompletos} incompletos CFE`,
      valores: [mes.registrados, mes.cerrados, mes.incompletos],
    })),
  }));
  const total = datos.meses.filter((mes) => mes.year === year).reduce(
    (sum, mes) => ({ registrados: sum.registrados + mes.registrados, cerrados: sum.cerrados + mes.cerrados, incompletos: sum.incompletos + mes.incompletos }),
    { registrados: 0, cerrados: 0, incompletos: 0 },
  );
  return (
    <Panel title="Comportamiento de expedientes por mes (datos reales)">
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <label>Año{" "}
          <select aria-label="Año de la gráfica" value={year} onChange={(event) => {
            const selected = Number(event.target.value);
            setYear(selected);
            setDestino(`${selected}-1`);
          }} className="rounded border border-[#8fb0d1] bg-white px-2 py-1">
            {years.map((ano) => <option key={ano} value={ano}>{ano}</option>)}
          </select>
        </label>
        <span>Total de {year}: {total.registrados} registrados · {total.cerrados} cerrados · {total.incompletos} incompletos CFE</span>
      </div>
      <p className="mb-2 text-xs">Desliza horizontalmente para recorrer todos los meses.</p>
      <GraficaBarras series={SERIES_REALES} grupos={grupos} destino={destino} />
    </Panel>
  );
}

// Sin props usa los datos de ejemplo de la demo; en modo local recibe expedientes y pendientes reales.
export default function GestorInicio({ proyectos, pendientes, datosReales = false, indicadores, datosDemo, plazoConfigurado = 22, gatesVencidos = 0 }: { proyectos: ProyectoTablero[]; pendientes: PendienteTablero[]; datosReales?: boolean; indicadores?: Indicadores; datosDemo?: DatosDemo; plazoConfigurado?: number; gatesVencidos?: number }) {
  const [filtro, setFiltro] = useState<"todos" | Estatus>("todos");
  const lista = proyectos.filter((p) => filtro === "todos" || p.estatus === filtro);
  const pendientesOrdenados = [...pendientes].sort((a, b) => {
    if (Boolean(a.vencido) !== Boolean(b.vencido)) return a.vencido ? -1 : 1;
    return (a.diasRestantes ?? 0) - (b.diasRestantes ?? 0);
  });

  return (
    <>
      <Panel title={datosReales ? "Metas del reto (línea base → meta)" : "Indicadores del reto (línea base y meta)"}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metas.map((m) => <MetaCard key={m.titulo} {...m} />)}
        </div>
        <p className="mt-2 text-xs font-semibold text-slate-700">Plazo configurado: {(plazoConfigurado / 5).toFixed(1)} semanas ({plazoConfigurado} días hábiles)</p>
      </Panel>
      {datosReales ? (
        <Panel title="Indicadores del reto (datos reales)">
          {!indicadores || indicadores.totalExpedientes === 0 ? <p className="text-sm">Aún no hay datos.</p> : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border-2 border-[#2563eb] bg-white p-3 sm:col-span-2 xl:col-span-4">
                <p className="text-sm font-bold">Expedientes por Gate</p>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {indicadores.porGate.map((item) => <li key={item.gate} className="text-xs">
                    <div className="flex justify-between gap-2"><b>Gate {item.gate} · {item.nombre}</b><span>{item.total}</span></div>
                    <div className="mt-1 h-3 overflow-hidden rounded bg-slate-100"><div className="h-full rounded bg-[#2563eb]" style={{ width: `${item.total / indicadores.totalExpedientes * 100}%` }} /></div>
                  </li>)}
                </ul>
              </div>
              <KpiCard titulo="Semáforo de expedientes" valor={indicadores.totalExpedientes} color="#2563eb" leyenda={
                <div className="flex flex-wrap gap-2 font-bold">
                  {(["entiempo", "riesgo", "atrasado"] as const).map((status) => <span key={status} className="flex items-center gap-1"><Dot tipo={status} />{ESTATUS_LABEL[status]}: {indicadores.semaforo[status]}</span>)}
                </div>
              } />
              <KpiCard titulo="Gates vencidos" valor={gatesVencidos} color={gatesVencidos > 0 ? "#dc2626" : "#10b981"} leyenda={gatesVencidos > 0 ? "Requieren atención" : "Sin vencimientos"} />
              <KpiCard titulo="Registro hasta acuse" color="#7c4dff" valor={indicadores.diasAcuse === null ? "Aún no hay datos" : indicadores.diasAcuse} leyenda={indicadores.diasAcuse === null ? undefined : "días promedio"} />
              <KpiCard titulo="Registro hasta alta" color="#10b981" valor={indicadores.diasAlta === null ? "Aún no hay datos" : indicadores.diasAlta} leyenda={indicadores.diasAlta === null ? undefined : "días promedio"} />
              <KpiCard titulo="Rechazos a la primera (CFE incompleto)" color="#f59e0b" valor={indicadores.rechazosPrimera} />
            </div>
          )}
        </Panel>
      ) : null}

      {datosReales && indicadores && <GraficaMensual datos={indicadores.mensuales} />}

      {!datosReales && <div className="grid gap-3 lg:grid-cols-2">
        <Panel title="Comportamiento de trámites (datos ilustrativos)">
          <GraficaBarras series={SERIES_DEMO} grupos={[{ id: "demo", label: "Semanas", barras: (datosDemo?.tendencia ?? []).map((t) => ({
            id: t.semana, label: t.semana, descripcion: `${t.semana}: ${t.entiempo} en tiempo, ${t.riesgo} con riesgo, ${t.atrasado} atrasados; datos ilustrativos`,
            valores: [t.entiempo, t.riesgo, t.atrasado],
          })) }]} />
        </Panel>

        <Panel title="Pendientes prioritarios">
          {pendientes.length === 0 && <p className="text-sm">No hay pendientes prioritarios.</p>}
          <ul className="space-y-2">
            {pendientesOrdenados.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3">
                <span>
                  <span className="block text-sm font-bold">{p.titulo}</span>
                  <span className="block text-xs text-slate-600">{p.folio}</span>
                </span>
                {p.urgente && <span className="flex items-center gap-1 text-xs font-bold"><Dot tipo="urgente" /> Urgente</span>}
              </li>
            ))}
          </ul>
        </Panel>
      </div>}

      <Panel title={datosReales ? "Proyectos" : "Proyectos (datos ilustrativos)"}>
        <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Filtrar por estatus">
          {FILTROS.map((f) => (
            <SmallButton key={f.id} active={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.label}</SmallButton>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs">
              <tr>
                <th className="py-1 pr-3">Folio</th><th className="pr-3">Proyecto / Cliente</th>
                <th className="pr-3">Trámite</th><th className="pr-3">Estatus</th><th>Etapa</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.folio} className="border-t border-[#8fb0d1]">
                  <td className="py-2 pr-3 font-bold">{p.folio}</td>
                  <td className="pr-3"><span className="block font-bold">{p.proyecto}</span><span className="block text-xs text-slate-600">{p.cliente}</span>{p.alertaVigencia && <AlertaVigenciaOficioBanner alerta={p.alertaVigencia} esGestor />}</td>
                  <td className="pr-3">{p.tramite}</td>
                  <td className="pr-3"><span className="flex items-center gap-2 font-bold"><Dot tipo={p.estatus} />{ESTATUS_LABEL[p.estatus]}</span></td>
                  <td className="font-bold">Gate {p.gate} · {ETAPAS[p.gate - 1]?.nombre ?? "Etapa"}</td>
                </tr>
              ))}
              {lista.length === 0 && (
                <tr><td colSpan={5} className="py-3 text-center text-sm">{datosReales && proyectos.length === 0 ? "Aún no hay datos." : "No hay proyectos con este estatus."}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
