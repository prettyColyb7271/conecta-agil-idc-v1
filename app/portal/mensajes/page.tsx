import { getAppMode } from "@/lib/adapters/config";
import { requireRole } from "@/lib/auth";
import { listExpedientes } from "@/lib/data/expedientes";
import { MessageBox, PageHeading } from "@/components/ui";
import SelectorMensajes from "./SelectorMensajes";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ expediente?: string }> }) {
  const user = await requireRole("cliente");
  if (getAppMode() !== "local" || !user) return <MessageBox>Mensajes todavía no está disponible en modo demo.</MessageBox>;
  const { expediente } = await searchParams;
  const expedientes = listExpedientes(user).map(({ id, folio }) => ({ id, folio }));
  return <><PageHeading title="Mensajes" /><SelectorMensajes expedientes={expedientes} inicial={expediente} /></>;
}
