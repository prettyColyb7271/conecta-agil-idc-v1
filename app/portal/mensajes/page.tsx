import { getAppMode } from "@/lib/adapters/config";
import { requireRole } from "@/lib/auth";
import { listExpedientes } from "@/lib/data/expedientes";
import { MessageBox, PageHeading } from "@/components/ui";
import SelectorMensajes from "./SelectorMensajes";
import ChatExpediente from "@/components/ChatExpediente";
import { getT } from "@/lib/i18n/servidor";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ expediente?: string }> }) {
  const user = await requireRole("cliente");
  const { t } = await getT();
  if (getAppMode() !== "local") return <><PageHeading title={t.comun.mensajes} /><ChatExpediente expedienteId="exp-demo" role="cliente" modoDemo /></>;
  if (!user) return <MessageBox tone="error">{t.chat.sesion}</MessageBox>;
  const { expediente } = await searchParams;
  const expedientes = listExpedientes(user).map(({ id, folio }) => ({ id, folio }));
  return <><PageHeading title={t.comun.mensajes} /><SelectorMensajes expedientes={expedientes} inicial={expediente} /></>;
}
