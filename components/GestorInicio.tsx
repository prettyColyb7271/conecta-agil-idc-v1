"use client";

import { useState } from "react";
import { Dot, KpiCard, MetaCard, Panel, SmallButton } from "@/components/ui";
import type { Estatus } from "@/data/mock";
import { ETAPAS } from "@/lib/etapas";
import type { AlertaVigenciaOficio } from "@/lib/vigencia-oficio";
import AlertaVigenciaOficioBanner from "@/components/AlertaVigenciaOficio";
import GraficaBarras from "@/components/GraficaBarras";
import { metas } from "@/lib/metas";
import type { MesIndicadores } from "@/lib/indicadores-mensuales";
import { useT } from "@/components/useT";
import { fmt } from "@/lib/i18n";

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

const SEMAFORO_KEY = { entiempo: "enTiempo", riesgo: "conRiesgo", atrasado: "atrasado" } as const;
const FILTROS: { id: "todos" | Estatus }[] = [
  { id: "todos" },
  { id: "atrasado" },
  { id: "riesgo" },
  { id: "entiempo" },
];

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
  const { t, idioma } = useT();
  const g = t.gestor;
  const nombreMes = (mes: number) => new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es-MX", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, mes - 1, 1)));
  const seriesReales = SERIES_REALES.map((serie) => ({ ...serie, label: { registrados: g.serieRegistrados, cerrados: g.serieCerrados, incompletos: g.serieIncompletos }[serie.key] ?? serie.label }));
  const [year, setYear] = useState(datos.yearActual);
  const [destino, setDestino] = useState(`${datos.yearActual}-${datos.mesActual}`);
  const years = [...new Set(datos.meses.map((mes) => mes.year))];
  const grupos = years.map((ano) => ({
    id: String(ano),
    label: String(ano),
    barras: datos.meses.filter((mes) => mes.year === ano).map((mes) => ({
      id: `${mes.year}-${mes.month}`,
      label: nombreMes(mes.month),
      descripcion: fmt(g.mesDescripcion, { mes: nombreMes(mes.month), year: mes.year, r: mes.registrados, c: mes.cerrados, i: mes.incompletos }),
      valores: [mes.registrados, mes.cerrados, mes.incompletos],
    })),
  }));
  const total = datos.meses.filter((mes) => mes.year === year).reduce(
    (sum, mes) => ({ registrados: sum.registrados + mes.registrados, cerrados: sum.cerrados + mes.cerrados, incompletos: sum.incompletos + mes.incompletos }),
    { registrados: 0, cerrados: 0, incompletos: 0 },
  );
  return (
    <Panel title={g.mensualTitulo}>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <label>{g.ano}{" "}
          <select aria-label={g.anoGrafica} value={year} onChange={(event) => {
            const selected = Number(event.target.value);
            setYear(selected);
            setDestino(`${selected}-1`);
          }} className="rounded border border-[#8fb0d1] bg-white px-2 py-1">
            {years.map((ano) => <option key={ano} value={ano}>{ano}</option>)}
          </select>
        </label>
        <span>{fmt(g.totalDe, { year, r: total.registrados, c: total.cerrados, i: total.incompletos })}</span>
      </div>
      <p className="mb-2 text-xs">{g.desliza}</p>
      <GraficaBarras series={seriesReales} grupos={grupos} destino={destino} />
    </Panel>
  );
}

// Sin props usa los datos de ejemplo de la demo; en modo local recibe expedientes y pendientes reales.
export default function GestorInicio({ proyectos, pendientes, datosReales = false, indicadores, datosDemo, plazoConfigurado = 22, gatesVencidos = 0 }: { proyectos: ProyectoTablero[]; pendientes: PendienteTablero[]; datosReales?: boolean; indicadores?: Indicadores; datosDemo?: DatosDemo; plazoConfigurado?: number; gatesVencidos?: number }) {
  const { t } = useT();
  const g = t.gestor;
  const estatusTexto = (estatus: Estatus) => t.semaforo[SEMAFORO_KEY[estatus]];
  const nombreGate = (gate: number) => (t.gates as Record<string, string>)[`G${gate - 1}`] ?? ETAPAS[gate - 1]?.nombre ?? g.etapa;
  const metasTraducidas = metas.map((m) => ({ ...m, titulo: { "Semanas a energización": t.cliente.metaSemanas, "Aceptación al primer ingreso": t.cliente.metaAceptacion, "Consulta de estatus": t.cliente.metaConsulta, "Horas de gestión por semana": g.metaHoras }[m.titulo] ?? m.titulo, hoy: m.hoy === "1 día" ? t.cliente.metaConsultaHoy : m.hoy }));
  const seriesDemo = SERIES_DEMO.map((serie) => ({ ...serie, label: t.semaforo[SEMAFORO_KEY[serie.key as Estatus]] }));
  const [filtro, setFiltro] = useState<"todos" | Estatus>("todos");
  const lista = proyectos.filter((p) => filtro === "todos" || p.estatus === filtro);
  const pendientesOrdenados = [...pendientes].sort((a, b) => {
    if (Boolean(a.vencido) !== Boolean(b.vencido)) return a.vencido ? -1 : 1;
    return (a.diasRestantes ?? 0) - (b.diasRestantes ?? 0);
  });

  return (
    <>
      <Panel title={datosReales ? g.metasReal : g.indicadoresReto}>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metasTraducidas.map((m) => <MetaCard key={m.titulo} {...m} leyenda={t.cliente.metaLeyenda} />)}
        </div>
        <p className="mt-2 text-xs font-semibold text-slate-700">{fmt(t.cliente.plazoConfigurado, { semanas: (plazoConfigurado / 5).toFixed(1), dias: plazoConfigurado })}</p>
      </Panel>
      {datosReales ? (
        <Panel title={g.indicadoresReales}>
          {!indicadores || indicadores.totalExpedientes === 0 ? <p className="text-sm">{g.sinDatos}</p> : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border-2 border-[#2563eb] bg-white p-3 sm:col-span-2 xl:col-span-4">
                <p className="text-sm font-bold">{g.expedientesPorGate}</p>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {indicadores.porGate.map((item) => <li key={item.gate} className="text-xs">
                    <div className="flex justify-between gap-2"><b>{fmt(g.gateN, { n: item.gate, nombre: nombreGate(item.gate) })}</b><span>{item.total}</span></div>
                    <div className="mt-1 h-3 overflow-hidden rounded bg-slate-100"><div className="h-full rounded bg-[#2563eb]" style={{ width: `${item.total / indicadores.totalExpedientes * 100}%` }} /></div>
                  </li>)}
                </ul>
              </div>
              <KpiCard titulo={g.semaforoExpedientes} valor={indicadores.totalExpedientes} color="#2563eb" leyenda={
                <div className="flex flex-wrap gap-2 font-bold">
                  {(["entiempo", "riesgo", "atrasado"] as const).map((status) => <span key={status} className="flex items-center gap-1"><Dot tipo={status} />{estatusTexto(status)}: {indicadores.semaforo[status]}</span>)}
                </div>
              } />
              <KpiCard titulo={t.glosario.gatesVencidos} valor={gatesVencidos} color={gatesVencidos > 0 ? "#dc2626" : "#10b981"} leyenda={gatesVencidos > 0 ? g.requierenAtencion : g.sinVencimientos} />
              <KpiCard titulo={g.registroAcuse} color="#7c4dff" valor={indicadores.diasAcuse === null ? g.sinDatos : indicadores.diasAcuse} leyenda={indicadores.diasAcuse === null ? undefined : g.diasPromedio} />
              <KpiCard titulo={g.registroAlta} color="#10b981" valor={indicadores.diasAlta === null ? g.sinDatos : indicadores.diasAlta} leyenda={indicadores.diasAlta === null ? undefined : g.diasPromedio} />
              <KpiCard titulo={g.rechazosPrimera} color="#f59e0b" valor={indicadores.rechazosPrimera} />
            </div>
          )}
        </Panel>
      ) : null}

      {datosReales && indicadores && <GraficaMensual datos={indicadores.mensuales} />}

      {!datosReales && <div className="grid gap-3 lg:grid-cols-2">
        <Panel title={g.tendenciaTitulo}>
          <GraficaBarras series={seriesDemo} grupos={[{ id: "demo", label: g.semanas, barras: (datosDemo?.tendencia ?? []).map((t) => ({
            id: t.semana, label: t.semana, descripcion: fmt(g.tendenciaDescripcion, { semana: t.semana, a: t.entiempo, b: t.riesgo, c: t.atrasado }),
            valores: [t.entiempo, t.riesgo, t.atrasado],
          })) }]} />
        </Panel>

        <Panel title={g.pendientesPrioritarios}>
          {pendientes.length === 0 && <p className="text-sm">{g.sinPendientesPrioritarios}</p>}
          <ul className="space-y-2">
            {pendientesOrdenados.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3">
                <span>
                  <span className="block text-sm font-bold">{p.titulo}</span>
                  <span className="block text-xs text-slate-600">{p.folio}</span>
                </span>
                {p.urgente && <span className="flex items-center gap-1 text-xs font-bold"><Dot tipo="urgente" /> {t.cliente.urgente}</span>}
              </li>
            ))}
          </ul>
        </Panel>
      </div>}

      <Panel title={datosReales ? g.proyectos : g.proyectosDemo}>
        <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label={g.filtrarEstatus}>
          {FILTROS.map((f) => (
            <SmallButton key={f.id} active={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.id === "todos" ? g.todos : f.id === "atrasado" ? g.atrasados : estatusTexto(f.id)}</SmallButton>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs">
              <tr>
                <th className="py-1 pr-3">{g.folio}</th><th className="pr-3">{g.proyectoCliente}</th>
                <th className="pr-3">{g.tramite}</th><th className="pr-3">{g.estatus}</th><th>{g.etapa}</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.folio} className="border-t border-[#8fb0d1]">
                  <td className="py-2 pr-3 font-bold">{p.folio}</td>
                  <td className="pr-3"><span className="block font-bold">{p.proyecto}</span><span className="block text-xs text-slate-600">{p.cliente}</span>{p.alertaVigencia && <AlertaVigenciaOficioBanner alerta={p.alertaVigencia} esGestor />}</td>
                  <td className="pr-3">{p.tramite}</td>
                  <td className="pr-3"><span className="flex items-center gap-2 font-bold"><Dot tipo={p.estatus} />{estatusTexto(p.estatus)}</span></td>
                  <td className="font-bold">{fmt(g.gateN, { n: p.gate, nombre: nombreGate(p.gate) })}</td>
                </tr>
              ))}
              {lista.length === 0 && (
                <tr><td colSpan={5} className="py-3 text-center text-sm">{datosReales && proyectos.length === 0 ? g.sinDatos : g.sinProyectosEstatus}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
