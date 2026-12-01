import Link from "next/link";
import { BotonImprimir, FechaImpresion } from "@/components/AccionesReporte";
import GraficaBarras from "@/components/GraficaBarras";
import { Dot, EmptyState, MetricCard, Panel } from "@/components/ui";
import { formatoFecha } from "@/lib/fechas";
import { getT } from "@/lib/i18n/servidor";
import { fmt, gateTexto, tensionTexto } from "@/lib/i18n";
import { nombreGate } from "@/lib/listado-expedientes";
import { etiquetaPeriodo, hayFiltrosReporte, parametrosReporte, type ExpedienteReporte, type FiltrosReporte, type Reporte } from "@/lib/reportes";

const CAMPO = "mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 text-sm font-normal text-[#0d1f33]";
const TABLA = "max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white";

export default async function ReporteGestor({ filtros, reporte, responsables, usuarioId, hoy }: {
  filtros: FiltrosReporte;
  reporte: Reporte;
  responsables: Array<{ id: string; nombre: string }>;
  usuarioId: string | null;
  hoy: Date;
}) {
  const { t, idioma } = await getT();
  const r = t.reportes;
  const SIN_DATOS = r.sinDatos;
  const numero = (valor: number | null) => valor === null ? "—" : idioma === "en" ? String(valor) : String(valor).replace(".", ",");
  const gate = (n: number) => gateTexto(nombreGate(n), idioma);
  const { resumen, tiempos, retrasos, total } = reporte;
  const vacio = resumen.total === 0;
  const responsable = filtros.responsable === "mis" ? r.misExpedientes : responsables.find((persona) => persona.id === filtros.responsable)?.nombre ?? r.todos;
  const textoFiltros = fmt(r.lineaFiltros, { p: etiquetaPeriodo(filtros, hoy, idioma), r: responsable, t: filtros.tension ? tensionTexto(filtros.tension, idioma) : r.tensionTodas });
  const csv = `/api/gestor/reportes/csv?${parametrosReporte(filtros)}`;
  return (
    <div className="space-y-3">
      <div className="reporte-solo-impresion" data-impresion-encabezado>
        <h1>{r.tituloImpresion}</h1>
        <p>{textoFiltros}</p>
        <p>{r.impresoEl} <FechaImpresion /> {r.horaHermosillo}</p>
      </div>

      <div data-sin-impresion>
        <Panel title={r.filtrosReporte}>
          <form key={JSON.stringify(filtros)} method="get" action="/gestor/reportes" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label={r.filtrosReporte}>
            <label className="text-sm font-semibold">{r.periodoPorAlta}
              <select name="periodo" defaultValue={filtros.periodo} className={CAMPO}>
                <option value="mes">{r.periodoMes}</option>
                <option value="mes_anterior">{r.periodoMesAnterior}</option>
                <option value="90d">{r.periodo90}</option>
                <option value="anio">{r.periodoAnio}</option>
                <option value="rango">{r.periodoRango}</option>
              </select>
            </label>
            <label className="text-sm font-semibold">{r.desdeRango}
              <input name="desde" type="date" defaultValue={filtros.desde} className={CAMPO} />
            </label>
            <label className="text-sm font-semibold">{r.hastaRango}
              <input name="hasta" type="date" defaultValue={filtros.hasta} className={CAMPO} />
            </label>
            <label className="text-sm font-semibold">{r.thResponsable}
              <select name="responsable" defaultValue={filtros.responsable} className={CAMPO}>
                <option value="">{r.todos}</option>
                {usuarioId && <option value="mis">{r.misExpedientes}</option>}
                {responsables.map((persona) => <option key={persona.id} value={persona.id}>{persona.nombre}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold">{t.gestor.tension}
              <select name="tension" defaultValue={filtros.tension ?? ""} className={CAMPO}>
                <option value="">{r.tensionTodas}</option>
                <option value="MT">{tensionTexto("MT", idioma)}</option>
                <option value="BT">{tensionTexto("BT", idioma)}</option>
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-5">
              <button type="submit" className="rounded-md bg-[#0d1f33] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1b3d66]">{r.aplicar}</button>
              {hayFiltrosReporte(filtros) && <Link href="/gestor/reportes" className="text-sm font-bold underline">{t.gestor.quitarFiltros}</Link>}
              <a href={csv} download className="rounded-md border border-[#1b3d66] bg-white px-3 py-2 text-xs font-semibold text-[#0d1f33] hover:bg-slate-50">{r.descargarCsv}</a>
              <BotonImprimir />
            </div>
          </form>
        </Panel>
      </div>

      <Panel title={r.resumen}>
        {vacio ? <EmptyState>{SIN_DATOS}</EmptyState> : (
          <div data-seccion="resumen" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <MetricCard label={r.mEnPeriodo} value={resumen.total} />
            <MetricCard label={r.mEnCurso} value={resumen.enCurso} />
            <MetricCard label={r.mTerminados} value={resumen.terminados} detail={r.mGate8} />
            <MetricCard label={r.mAtrasados} value={resumen.atrasados} />
            <MetricCard label={r.mRiesgo} value={resumen.riesgo} />
          </div>
        )}
      </Panel>

      <Panel title={r.porGateTitulo}>
        {resumen.enCurso === 0 ? <EmptyState>{SIN_DATOS}</EmptyState> : (
          <div data-seccion="por-gate">
            <GraficaBarras horizontal series={[{ key: "n", label: r.serieExpedientes, color: "#3d6a99", sigla: "E" }]}
              grupos={[{ id: "gates", label: "", barras: reporte.porGate.map((cantidad, index) => ({
                id: `g${index + 1}`, label: gate(index + 1), descripcion: fmt(r.gateEnCurso, { gate: gate(index + 1), n: cantidad }), valores: [cantidad],
              })) }]} />
          </div>
        )}
      </Panel>

      <Panel title={r.tiempoTitulo}>
        {vacio ? <EmptyState>{SIN_DATOS}</EmptyState> : (
          <div className={TABLA}>
            <table data-seccion="tiempos" aria-label={r.tiempoAria} className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-700">
                <tr>{[r.thGate, r.thCerrados, r.thPromedio, r.thMaximo, r.thPlazo].map((titulo) => <th key={titulo} scope="col" className="px-3 py-2">{titulo}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tiempos.map((fila) => (
                  <tr key={fila.gate} data-gate={fila.gate} data-excede={fila.excede ? "si" : "no"} className="align-top">
                    <td className="px-3 py-2">{gateTexto(fila.nombre, idioma)}</td>
                    <td className="px-3 py-2">{fila.cerrados}</td>
                    <td className={`px-3 py-2 ${fila.excede ? "font-bold text-red-700" : ""}`}>{numero(fila.promedio)}{fila.excede && r.excede}</td>
                    <td className="px-3 py-2">{numero(fila.maximo)}</td>
                    <td className="px-3 py-2">{numero(fila.plazo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title={r.retrasosTitulo}>
        {retrasos.length === 0 ? <EmptyState>{vacio ? SIN_DATOS : r.sinRetrasos}</EmptyState> : (
          <div className={TABLA}>
            <table data-seccion="retrasos" aria-label={r.retrasosAria} className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-700">
                <tr>{[r.thFolio, r.thCliente, r.thGate, r.thDiasAtraso, r.thResponsable].map((titulo) => <th key={titulo} scope="col" className="px-3 py-2">{titulo}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {retrasos.map((fila: ExpedienteReporte) => (
                  <tr key={fila.id} data-folio={fila.folio} className="align-top">
                    <td className="px-3 py-2"><Link href={`/gestor?expediente=${encodeURIComponent(fila.id)}`} className="font-bold underline">{fila.folio}</Link></td>
                    <td className="px-3 py-2">{fila.cliente}</td>
                    <td className="px-3 py-2">{gate(fila.gate)}</td>
                    <td className="px-3 py-2 whitespace-nowrap"><span className="inline-flex items-center gap-2 font-semibold"><Dot tipo="atrasado" />{fila.atraso > 0 ? fila.atraso : r.requisitoObservado}</span></td>
                    <td className="px-3 py-2">{fila.responsable ?? r.sinResponsable}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title={r.totalTitulo}>
        {total.terminados === 0 ? <EmptyState>{vacio ? SIN_DATOS : r.sinTerminados}</EmptyState> : (
          <div data-seccion="total" className="space-y-2">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MetricCard label={r.mPromedio} value={numero(total.promedio)} detail={total.excedeMeta ? r.excedeMeta : r.dentroMeta} />
              <MetricCard label={r.mMinimo} value={numero(total.minimo)} />
              <MetricCard label={r.mMaximo} value={numero(total.maximo)} />
              <MetricCard label={r.mMeta} value={total.meta} detail={r.semanas} />
            </div>
            <p className="text-sm">{total.terminados} {total.terminados === 1 ? r.terminadoUno : r.terminadoVarios} {fmt(r.terminadoDetalle, { meta: total.meta })}</p>
          </div>
        )}
      </Panel>
      <p data-sin-impresion className="text-xs">{fmt(r.ultimaGeneracion, { fecha: formatoFecha(hoy) })}</p>
    </div>
  );
}
