import Link from "next/link";
import { Dot, EmptyState, Panel } from "@/components/ui";
import { getT } from "@/lib/i18n/servidor";
import { fmt, gateTexto, tensionTexto, type Idioma } from "@/lib/i18n";
import { formatoFecha } from "@/lib/fechas";
import { contadores, hayFiltros, nombreGate as nombreGateEs, paginar, urlListado, type FilaExpediente, type Filtros } from "@/lib/listado-expedientes";
import { ETAPAS } from "@/lib/etapas";

const CAMPO = "mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 text-sm font-normal text-[#0d1f33]";

function Semaforo({ estatus, etiqueta }: { estatus: FilaExpediente["estatus"]; etiqueta: string }) {
  return <span className="inline-flex items-center gap-2 font-semibold"><Dot tipo={estatus} />{etiqueta}</span>;
}


export default async function ListaExpedientes({ filas, filtros, usuarioId, responsables }: { filas: FilaExpediente[]; filtros: Filtros; usuarioId: string | null; responsables: Array<{ id: string; nombre: string }> }) {
  const { t, idioma } = await getT();
  const g = t.gestor;
  const sem = { entiempo: t.semaforo.enTiempo, riesgo: t.semaforo.conRiesgo, atrasado: t.semaforo.atrasado };
  const diaTexto = (fila: FilaExpediente) => fila.dia !== null && fila.plazo !== null ? fmt(g.diaGate, { n: fila.dia, m: fila.plazo }) : g.sinPlazo;
  const nombreGate = (n: number) => gateTexto(nombreGateEs(n), idioma as Idioma);
  const resumen = contadores(filas);
  const pagina = paginar(filas, filtros.pagina);
  const enlace = (numero: number) => urlListado(filtros, numero);
  return (
    <Panel title={g.expedientes}>
      <form key={JSON.stringify(filtros)} method="get" action="/gestor/expedientes" className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label={g.filtrosExpedientes}>
        <label className="text-sm font-semibold">{g.gate}
          <select name="gate" defaultValue={filtros.gate ?? ""} className={CAMPO}>
            <option value="">{g.todos}</option>
            {ETAPAS.map((etapa, index) => <option key={etapa.code} value={index + 1}>{nombreGate(index + 1)}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">{g.semaforo}
          <select name="semaforo" defaultValue={filtros.semaforo ?? ""} className={CAMPO}>
            <option value="">{g.todos}</option>
            <option value="atrasado">{t.semaforo.atrasado}</option>
            <option value="riesgo">{t.semaforo.conRiesgo}</option>
            <option value="entiempo">{t.semaforo.enTiempo}</option>
          </select>
        </label>
        <label className="text-sm font-semibold">{g.responsable}
          <select name="responsable" defaultValue={filtros.responsable} className={CAMPO}>
            <option value="">{g.todos}</option>
            {usuarioId && <option value="mis">{g.misExpedientes}</option>}
            {responsables.map((persona) => <option key={persona.id} value={persona.id}>{persona.nombre}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">{g.tension}
          <select name="tension" defaultValue={filtros.tension ?? ""} className={CAMPO}>
            <option value="">{g.tensionTodas}</option>
            <option value="MT">{tensionTexto("MT", idioma)}</option>
            <option value="BT">{tensionTexto("BT", idioma)}</option>
          </select>
        </label>
        <label className="text-sm font-semibold">{g.folioOCliente}
          <input name="q" type="search" maxLength={80} defaultValue={filtros.q} className={CAMPO} />
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-5">
          <button type="submit" className="rounded-md bg-[#0d1f33] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1b3d66]">{g.filtrar}</button>
          {hayFiltros(filtros) && <Link href="/gestor/expedientes" className="text-sm font-bold underline">{g.quitarFiltros}</Link>}
        </div>
      </form>

      <p data-contadores className="mb-3 text-sm font-bold">{resumen.total} {resumen.total === 1 ? g.unExpediente : g.variosExpedientes} · {resumen.atrasados} {resumen.atrasados === 1 ? g.unAtrasado : g.variosAtrasados} · {resumen.riesgo} {g.conRiesgoN}</p>

      {!filas.length ? (
        <div className="space-y-3">
          <EmptyState>{g.sinExpedientesFiltros}</EmptyState>
          {hayFiltros(filtros) && <Link href="/gestor/expedientes" className="inline-block rounded-md bg-[#0d1f33] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1b3d66]">{g.quitarFiltros}</Link>}
        </div>
      ) : (
        <>
          <div data-vista="tabla" className="hidden max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white lg:block">
            <table aria-label={g.expedientes} className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-700">
                <tr>
                  {[g.folio, g.colCliente, g.colGateActual, g.colDiaGate, g.semaforo, g.responsable, g.colTension, g.colActualizacion].map((titulo) => <th key={titulo} scope="col" className="px-3 py-2">{titulo}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pagina.items.map((fila) => (
                  <tr key={fila.id} data-folio={fila.folio} className="align-top even:bg-slate-50/60">
                    <td className="px-3 py-2"><Link href={`/gestor?expediente=${encodeURIComponent(fila.id)}`} className="font-bold underline">{fila.folio}</Link></td>
                    <td className="px-3 py-2">{fila.cliente}</td>
                    <td className="px-3 py-2">{nombreGate(fila.gate)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{diaTexto(fila)}</td>
                    <td className="px-3 py-2"><Semaforo estatus={fila.estatus} etiqueta={sem[fila.estatus]} /></td>
                    <td className="px-3 py-2">{fila.responsable ?? g.sinResponsable}</td>
                    <td className="px-3 py-2">{tensionTexto(fila.tension, idioma)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatoFecha(fila.actualizado)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul data-vista="tarjetas" className="space-y-2 lg:hidden" aria-label={g.expedientes}>
            {pagina.items.map((fila) => (
              <li key={fila.id} data-folio={fila.folio} className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/gestor?expediente=${encodeURIComponent(fila.id)}`} className="break-all font-bold underline">{fila.folio}</Link>
                  <Semaforo estatus={fila.estatus} etiqueta={sem[fila.estatus]} />
                </div>
                <p className="mt-1 break-words font-semibold">{fila.cliente}</p>
                <p className="break-words">{nombreGate(fila.gate)} · {diaTexto(fila)}</p>
                <p className="break-words">{fmt(g.responsableTension, { nombre: fila.responsable ?? g.sinResponsable, tension: tensionTexto(fila.tension, idioma) })}</p>
                <p className="text-xs text-slate-600">{fmt(g.actualizado, { fecha: formatoFecha(fila.actualizado) })}</p>
              </li>
            ))}
          </ul>

          {pagina.paginas > 1 && (
            <nav aria-label={g.paginacion} className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold">
              {pagina.pagina > 1 && <Link href={enlace(pagina.pagina - 1)} className="underline">{g.anterior}</Link>}
              <span>{fmt(g.paginaDe, { n: pagina.pagina, m: pagina.paginas })}</span>
              {pagina.pagina < pagina.paginas && <Link href={enlace(pagina.pagina + 1)} className="underline">{g.siguiente}</Link>}
            </nav>
          )}
        </>
      )}
    </Panel>
  );
}
