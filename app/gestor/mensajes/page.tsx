import Link from "next/link";
import { getAppMode } from "@/lib/adapters/config";
import { requireRole } from "@/lib/auth";
import { listarConversaciones } from "@/lib/data/mensajes";
import { formatoFechaHora } from "@/lib/fechas";
import { EmptyState, MessageBox, PageHeading, Panel } from "@/components/ui";
import { getT } from "@/lib/i18n/servidor";
import { fmt } from "@/lib/i18n";
import DemoConversaciones from "./DemoConversaciones";

export const instant = false;

export default async function Page() {
  const user = await requireRole("coordinador_idc");
  const { t } = await getT();
  const g = t.gestor;
  if (getAppMode() !== "local") return <><PageHeading title={g.mensajes} /><DemoConversaciones /></>;
  if (!user) return <MessageBox tone="error">{g.sesionError}</MessageBox>;
  const conversaciones = listarConversaciones(user);
  return <>
    <PageHeading title={g.mensajes} />
    <Panel title={g.conversacionesPorExpediente}>
      {!conversaciones.length ? <EmptyState>{g.sinConversaciones}</EmptyState> : <ul className="space-y-2">
        {conversaciones.map((item) => <li key={item.id} className="rounded bg-white p-3 text-sm">
            <Link href={`/gestor?expediente=${encodeURIComponent(item.id)}`} className="font-bold underline">{item.folio}</Link>
            <p>{item.cliente}</p>
            <p>{fmt(g.ultimoMensaje, { autor: item.ultimo_rol === "cliente" ? g.autorCliente : g.autorIdc, cuando: item.ultimo_at ? formatoFechaHora(item.ultimo_at) : g.sinMensajes })}</p>
            <p>{fmt(g.sinLeerEspera, { n: item.no_leidos, espera: item.espera ?? g.sinRespuestaPendiente })}</p>
          </li>)}
      </ul>}
    </Panel>
  </>;
}
