import Link from "next/link";
import { BotonImprimir, FechaImpresion } from "@/components/AccionesReporte";
import GraficaBarras from "@/components/GraficaBarras";
import { Dot, EmptyState, MetricCard, Panel } from "@/components/ui";
import { formatoFecha } from "@/lib/fechas";
import { nombreGate } from "@/lib/listado-expedientes";
import { etiquetaPeriodo, hayFiltrosReporte, parametrosReporte, type ExpedienteReporte, type FiltrosReporte, type Reporte } from "@/lib/reportes";

const CAMPO = "mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 text-sm font-normal text-[#0d1f33]";
const TABLA = "max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white";
const SIN_DATOS = "No hay expedientes en este periodo";
const numero = (valor: number | null) => valor === null ? "—" : String(valor).replace(".", ",");

export default function ReporteGestor({ filtros, reporte, responsables, usuarioId, hoy }: {
  filtros: FiltrosReporte;
  reporte: Reporte;
  responsables: Array<{ id: string; nombre: string }>;
  usuarioId: string | null;
  hoy: Date;
}) {
  const { resumen, tiempos, retrasos, total } = reporte;
  const vacio = resumen.total === 0;
  const responsable = filtros.responsable === "mis" ? "Mis expedientes" : responsables.find((persona) => persona.id === filtros.responsable)?.nombre ?? "Todos";
  const textoFiltros = `Periodo: ${etiquetaPeriodo(filtros, hoy)} · Responsable: ${responsable} · Tensión: ${filtros.tension ?? "MT y BT"}`;
  const csv = `/api/gestor/reportes/csv?${parametrosReporte(filtros)}`;
  return (
    <div className="space-y-3">
      <div className="reporte-solo-impresion" data-impresion-encabezado>
        <h1>Reporte de expedientes · Conecta Ágil IDC</h1>
        <p>{textoFiltros}</p>
        <p>Impreso el <FechaImpresion /> (hora de Hermosillo)</p>
      </div>

      <div data-sin-impresion>
        <Panel title="Filtros del reporte">
          <form key={JSON.stringify(filtros)} method="get" action="/gestor/reportes" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Filtros del reporte">
            <label className="text-sm font-semibold">Periodo (por fecha de alta)
              <select name="periodo" defaultValue={filtros.periodo} className={CAMPO}>
                <option value="mes">Este mes</option>
                <option value="mes_anterior">Mes anterior</option>
                <option value="90d">Últimos 90 días</option>
                <option value="anio">Este año</option>
                <option value="rango">Rango de fechas</option>
              </select>
            </label>
            <label className="text-sm font-semibold">Desde (solo con rango)
              <input name="desde" type="date" defaultValue={filtros.desde} className={CAMPO} />
            </label>
            <label className="text-sm font-semibold">Hasta (solo con rango)
              <input name="hasta" type="date" defaultValue={filtros.hasta} className={CAMPO} />
            </label>
            <label className="text-sm font-semibold">Responsable
              <select name="responsable" defaultValue={filtros.responsable} className={CAMPO}>
                <option value="">Todos</option>
                {usuarioId && <option value="mis">Mis expedientes</option>}
                {responsables.map((persona) => <option key={persona.id} value={persona.id}>{persona.nombre}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold">Tensión
              <select name="tension" defaultValue={filtros.tension ?? ""} className={CAMPO}>
                <option value="">MT y BT</option>
                <option value="MT">MT</option>
                <option value="BT">BT</option>
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-5">
              <button type="submit" className="rounded-md bg-[#0d1f33] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1b3d66]">Aplicar</button>
              {hayFiltrosReporte(filtros) && <Link href="/gestor/reportes" className="text-sm font-bold underline">Quitar filtros</Link>}
              <a href={csv} download className="rounded-md border border-[#1b3d66] bg-white px-3 py-2 text-xs font-semibold text-[#0d1f33] hover:bg-slate-50">Descargar CSV</a>
              <BotonImprimir />
            </div>
          </form>
        </Panel>
      </div>

      <Panel title="Resumen">
        {vacio ? <EmptyState>{SIN_DATOS}</EmptyState> : (
          <div data-seccion="resumen" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <MetricCard label="Expedientes en el periodo" value={resumen.total} />
            <MetricCard label="En curso" value={resumen.enCurso} />
            <MetricCard label="Terminados" value={resumen.terminados} detail="Gate 8 cerrado" />
            <MetricCard label="Atrasados ahora" value={resumen.atrasados} />
            <MetricCard label="Con riesgo ahora" value={resumen.riesgo} />
          </div>
        )}
      </Panel>

      <Panel title="Expedientes por Gate (en curso, hoy)">
        {resumen.enCurso === 0 ? <EmptyState>{SIN_DATOS}</EmptyState> : (
          <div data-seccion="por-gate">
            <GraficaBarras horizontal series={[{ key: "n", label: "Expedientes", color: "#3d6a99", sigla: "E" }]}
              grupos={[{ id: "gates", label: "", barras: reporte.porGate.map((cantidad, index) => ({
                id: `g${index + 1}`, label: nombreGate(index + 1), descripcion: `${nombreGate(index + 1)}: ${cantidad} en curso`, valores: [cantidad],
              })) }]} />
          </div>
        )}
      </Panel>

      <Panel title="Tiempo por Gate (Gates cerrados del periodo, días hábiles)">
        {vacio ? <EmptyState>{SIN_DATOS}</EmptyState> : (
          <div className={TABLA}>
            <table data-seccion="tiempos" aria-label="Tiempo por Gate" className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-700">
                <tr>{["Gate", "Cerrados", "Promedio", "Máximo", "Plazo"].map((titulo) => <th key={titulo} scope="col" className="px-3 py-2">{titulo}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tiempos.map((fila) => (
                  <tr key={fila.gate} data-gate={fila.gate} data-excede={fila.excede ? "si" : "no"} className="align-top">
                    <td className="px-3 py-2">{fila.nombre}</td>
                    <td className="px-3 py-2">{fila.cerrados}</td>
                    <td className={`px-3 py-2 ${fila.excede ? "font-bold text-red-700" : ""}`}>{numero(fila.promedio)}{fila.excede && " · Excede el plazo"}</td>
                    <td className="px-3 py-2">{numero(fila.maximo)}</td>
                    <td className="px-3 py-2">{numero(fila.plazo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Retrasos (Gates vencidos hoy)">
        {retrasos.length === 0 ? <EmptyState>{vacio ? SIN_DATOS : "No hay expedientes atrasados en este periodo"}</EmptyState> : (
          <div className={TABLA}>
            <table data-seccion="retrasos" aria-label="Retrasos" className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-700">
                <tr>{["Folio", "Cliente", "Gate", "Días de atraso", "Responsable"].map((titulo) => <th key={titulo} scope="col" className="px-3 py-2">{titulo}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {retrasos.map((fila: ExpedienteReporte) => (
                  <tr key={fila.id} data-folio={fila.folio} className="align-top">
                    <td className="px-3 py-2"><Link href={`/gestor?expediente=${encodeURIComponent(fila.id)}`} className="font-bold underline">{fila.folio}</Link></td>
                    <td className="px-3 py-2">{fila.cliente}</td>
                    <td className="px-3 py-2">{nombreGate(fila.gate)}</td>
                    <td className="px-3 py-2 whitespace-nowrap"><span className="inline-flex items-center gap-2 font-semibold"><Dot tipo="atrasado" />{fila.atraso > 0 ? fila.atraso : "Requisito observado"}</span></td>
                    <td className="px-3 py-2">{fila.responsable ?? "Sin responsable"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Total del trámite (terminados, días hábiles)">
        {total.terminados === 0 ? <EmptyState>{vacio ? SIN_DATOS : "No hay expedientes terminados en este periodo"}</EmptyState> : (
          <div data-seccion="total" className="space-y-2">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricCard label="Promedio" value={numero(total.promedio)} detail={total.excedeMeta ? "Excede la meta" : "Dentro de la meta"} />
              <MetricCard label="Mínimo" value={numero(total.minimo)} />
              <MetricCard label="Máximo" value={numero(total.maximo)} />
              <MetricCard label="Meta" value={total.meta} detail="4.4 semanas" />
            </div>
            <p className="text-sm">{total.terminados} {total.terminados === 1 ? "expediente terminado" : "expedientes terminados"} · del alta al cierre del Gate 8, contra la meta de {total.meta} días hábiles.</p>
          </div>
        )}
      </Panel>
      <p data-sin-impresion className="text-xs">Última generación: {formatoFecha(hoy)}</p>
    </div>
  );
}
