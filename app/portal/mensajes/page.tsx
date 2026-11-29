import { getAppMode } from "@/lib/adapters/config";
import { requireRole } from "@/lib/auth";
import { listExpedientes } from "@/lib/data/expedientes";
import { MessageBox, PageHeading } from "@/components/ui";
import SelectorMensajes from "./SelectorMensajes";
import ChatExpediente from "@/components/ChatExpediente";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ expediente?: string }> }) {
  const user = await requireRole("cliente");
  if (getAppMode() !== "local") return <><PageHeading title="Mensajes" /><ChatExpediente expedienteId="exp-demo" role="cliente" modoDemo /></>;
  if (!user) return <MessageBox tone="error">No fue posible consultar tu sesión.</MessageBox>;
  const { expediente } = await searchParams;
  const expedientes = listExpedientes(user).map(({ id, folio }) => ({ id, folio }));
  return <><PageHeading title="Mensajes" /><SelectorMensajes expedientes={expedientes} inicial={expediente} /></>;
}
