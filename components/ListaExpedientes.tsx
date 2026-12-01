import Link from "next/link";
import { Dot, EmptyState, ESTATUS_LABEL, Panel } from "@/components/ui";
import { formatoFecha } from "@/lib/fechas";
import { contadores, hayFiltros, nombreGate, paginar, urlListado, type FilaExpediente, type Filtros } from "@/lib/listado-expedientes";
import { ETAPAS } from "@/lib/etapas";

const CAMPO = "mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 text-sm font-normal text-[#0d1f33]";

function Semaforo({ estatus }: { estatus: FilaExpediente["estatus"] }) {
  return <span className="inline-flex items-center gap-2 font-semibold"><Dot tipo={estatus} />{ESTATUS_LABEL[estatus]}</span>;
}

const diaTexto = (fila: FilaExpediente) => fila.dia !== null && fila.plazo !== null ? `Día ${fila.dia} de ${fila.plazo}` : "Sin plazo";

export default function ListaExpedientes({ filas, filtros, usuarioId, responsables }: { filas: FilaExpediente[]; filtros: Filtros; usuarioId: string | null; responsables: Array<{ id: string; nombre: string }> }) {
  const resumen = contadores(filas);
  const pagina = paginar(filas, filtros.pagina);
  const enlace = (numero: number) => urlListado(filtros, numero);
  return (
    <Panel title="Expedientes">
      <form key={JSON.stringify(filtros)} method="get" action="/gestor/expedientes" className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Filtros de expedientes">
        <label className="text-sm font-semibold">Gate
          <select name="gate" defaultValue={filtros.gate ?? ""} className={CAMPO}>
            <option value="">Todos</option>
            {ETAPAS.map((etapa, index) => <option key={etapa.code} value={index + 1}>{nombreGate(index + 1)}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">Semáforo
          <select name="semaforo" defaultValue={filtros.semaforo ?? ""} className={CAMPO}>
            <option value="">Todos</option>
            <option value="atrasado">Atrasado</option>
            <option value="riesgo">Con riesgo</option>
            <option value="entiempo">En tiempo</option>
          </select>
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
        <label className="text-sm font-semibold">Folio o cliente
          <input name="q" type="search" maxLength={80} defaultValue={filtros.q} className={CAMPO} />
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-5">
          <button type="submit" className="rounded-md bg-[#0d1f33] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1b3d66]">Filtrar</button>
          {hayFiltros(filtros) && <Link href="/gestor/expedientes" className="text-sm font-bold underline">Quitar filtros</Link>}
        </div>
      </form>

      <p data-contadores className="mb-3 text-sm font-bold">{resumen.total} {resumen.total === 1 ? "expediente" : "expedientes"} · {resumen.atrasados} {resumen.atrasados === 1 ? "atrasado" : "atrasados"} · {resumen.riesgo} con riesgo</p>

      {!filas.length ? (
        <div className="space-y-3">
          <EmptyState>No hay expedientes con estos filtros</EmptyState>
          {hayFiltros(filtros) && <Link href="/gestor/expedientes" className="inline-block rounded-md bg-[#0d1f33] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1b3d66]">Quitar filtros</Link>}
        </div>
      ) : (
        <>
          <div data-vista="tabla" className="hidden max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white lg:block">
            <table aria-label="Expedientes" className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-700">
                <tr>
                  {["Folio", "Cliente", "Gate actual", "Día del Gate", "Semáforo", "Responsable", "MT/BT", "Última actualización"].map((titulo) => <th key={titulo} scope="col" className="px-3 py-2">{titulo}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pagina.items.map((fila) => (
                  <tr key={fila.id} data-folio={fila.folio} className="align-top even:bg-slate-50/60">
                    <td className="px-3 py-2"><Link href={`/gestor?expediente=${encodeURIComponent(fila.id)}`} className="font-bold underline">{fila.folio}</Link></td>
                    <td className="px-3 py-2">{fila.cliente}</td>
                    <td className="px-3 py-2">{nombreGate(fila.gate)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{diaTexto(fila)}</td>
                    <td className="px-3 py-2"><Semaforo estatus={fila.estatus} /></td>
                    <td className="px-3 py-2">{fila.responsable ?? "Sin responsable"}</td>
                    <td className="px-3 py-2">{fila.tension}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{formatoFecha(fila.actualizado)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul data-vista="tarjetas" className="space-y-2 lg:hidden" aria-label="Expedientes">
            {pagina.items.map((fila) => (
              <li key={fila.id} data-folio={fila.folio} className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`/gestor?expediente=${encodeURIComponent(fila.id)}`} className="break-all font-bold underline">{fila.folio}</Link>
                  <Semaforo estatus={fila.estatus} />
                </div>
                <p className="mt-1 break-words font-semibold">{fila.cliente}</p>
                <p className="break-words">{nombreGate(fila.gate)} · {diaTexto(fila)}</p>
                <p className="break-words">Responsable: {fila.responsable ?? "Sin responsable"} · {fila.tension}</p>
                <p className="text-xs text-slate-600">Actualizado: {formatoFecha(fila.actualizado)}</p>
              </li>
            ))}
          </ul>

          {pagina.paginas > 1 && (
            <nav aria-label="Paginación" className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold">
              {pagina.pagina > 1 && <Link href={enlace(pagina.pagina - 1)} className="underline">Anterior</Link>}
              <span>Página {pagina.pagina} de {pagina.paginas}</span>
              {pagina.pagina < pagina.paginas && <Link href={enlace(pagina.pagina + 1)} className="underline">Siguiente</Link>}
            </nav>
          )}
        </>
      )}
    </Panel>
  );
}
