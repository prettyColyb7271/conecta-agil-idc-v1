import Link from "next/link";
import { redirect } from "next/navigation";
import { Dot, EmptyState, PageHeading, Panel } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { cargarFilasGestor } from "@/lib/listado-datos";
import { getT } from "@/lib/i18n/servidor";
import { fmt } from "@/lib/i18n";
import { agruparClientes, paginar } from "@/lib/listado-expedientes";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole("coordinador_idc");
  if (user?.mustChangePassword) redirect("/cambiar-contrasena");
  const { t } = await getT();
  const g = t.gestor;
  const sem = { entiempo: t.semaforo.enTiempo, riesgo: t.semaforo.conRiesgo, atrasado: t.semaforo.atrasado };
  const parametros = await searchParams;
  const q = (Array.isArray(parametros.q) ? parametros.q[0] : parametros.q ?? "").trim().slice(0, 80);
  const numero = Number(Array.isArray(parametros.pagina) ? parametros.pagina[0] : parametros.pagina);
  const { filas } = await cargarFilasGestor(user);
  const clientes = agruparClientes(filas, q);
  const pagina = paginar(clientes, Number.isInteger(numero) ? numero : 1);
  const enlace = (destino: number) => {
    const consulta = new URLSearchParams();
    if (q) consulta.set("q", q);
    if (destino > 1) consulta.set("pagina", String(destino));
    return consulta.size ? `/gestor/clientes?${consulta}` : "/gestor/clientes";
  };
  return <>
    <PageHeading title={g.clientes} />
    <Panel title={g.clientesConExpedientes}>
      <form key={q} method="get" action="/gestor/clientes" className="mb-4 flex flex-wrap items-end gap-3" aria-label={g.buscarCliente}>
        <label className="min-w-0 flex-1 text-sm font-semibold sm:max-w-sm">{g.nombreCliente}
          <input name="q" type="search" maxLength={80} defaultValue={q} className="mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 text-sm font-normal text-[#0d1f33]" />
        </label>
        <button type="submit" className="rounded-md bg-[#0d1f33] px-3 py-2 text-xs font-semibold text-white hover:bg-[#1b3d66]">{t.comun.buscar}</button>
        {q && <Link href="/gestor/clientes" className="text-sm font-bold underline">{g.quitarBusqueda}</Link>}
      </form>
      {!clientes.length ? <EmptyState>{g.sinClientes}{q ? g.paraEstaBusqueda : ""}</EmptyState> : (
        <ul className="space-y-2" aria-label={g.clientes}>
          {pagina.items.map((cliente) => (
            <li key={cliente.clienteId} data-cliente={cliente.nombre} className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="break-words font-bold">{cliente.nombre}</p>
                <span className="inline-flex items-center gap-2 font-semibold"><Dot tipo={cliente.peor} />{sem[cliente.peor]}</span>
              </div>
              <p className="mt-1">{cliente.expedientes.length} {cliente.expedientes.length === 1 ? g.unExpediente : g.variosExpedientes}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                {cliente.expedientes.map((item) => <Link key={item.id} href={`/gestor?expediente=${encodeURIComponent(item.id)}`} className="break-all font-bold underline">{item.folio}</Link>)}
              </p>
            </li>
          ))}
        </ul>
      )}
      {pagina.paginas > 1 && (
        <nav aria-label={g.paginacion} className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold">
          {pagina.pagina > 1 && <Link href={enlace(pagina.pagina - 1)} className="underline">{g.anterior}</Link>}
          <span>{fmt(g.paginaDe, { n: pagina.pagina, m: pagina.paginas })}</span>
          {pagina.pagina < pagina.paginas && <Link href={enlace(pagina.pagina + 1)} className="underline">{g.siguiente}</Link>}
        </nav>
      )}
    </Panel>
  </>;
}
