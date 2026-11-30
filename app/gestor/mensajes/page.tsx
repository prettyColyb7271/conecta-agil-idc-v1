import Link from "next/link";
import { getAppMode } from "@/lib/adapters/config";
import { requireRole } from "@/lib/auth";
import { listarConversaciones } from "@/lib/data/mensajes";
import { formatoFechaHora } from "@/lib/fechas";
import { EmptyState, MessageBox, PageHeading, Panel } from "@/components/ui";
import DemoConversaciones from "./DemoConversaciones";

export const instant = false;

export default async function Page() {
  const user = await requireRole("coordinador_idc");
  if (getAppMode() !== "local") return <><PageHeading title="Mensajes" /><DemoConversaciones /></>;
  if (!user) return <MessageBox tone="error">No fue posible consultar tu sesión.</MessageBox>;
  const conversaciones = listarConversaciones(user);
  return <>
    <PageHeading title="Mensajes" />
    <Panel title="Conversaciones por expediente">
      {!conversaciones.length ? <EmptyState>Aún no hay conversaciones.</EmptyState> : <ul className="space-y-2">
        {conversaciones.map((item) => <li key={item.id} className="rounded bg-white p-3 text-sm">
            <Link href={`/gestor?expediente=${encodeURIComponent(item.id)}`} className="font-bold underline">{item.folio}</Link>
            <p>{item.cliente}</p>
            <p>Último mensaje: {item.ultimo_rol === "cliente" ? "Cliente" : "IDC"} · {item.ultimo_at ? formatoFechaHora(item.ultimo_at) : "Sin mensajes"}</p>
            <p>{item.no_leidos} sin leer · Espera: {item.espera ?? "Sin respuesta pendiente"}</p>
          </li>)}
      </ul>}
    </Panel>
  </>;
}
