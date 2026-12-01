import { redirect } from "next/navigation";
import ListaExpedientes from "@/components/ListaExpedientes";
import { PageHeading } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { cargarFilasGestor } from "@/lib/listado-datos";
import { getT } from "@/lib/i18n/servidor";
import { filtrarFilas, leerFiltros, ordenarFilas, responsablesDe } from "@/lib/listado-expedientes";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireRole("coordinador_idc");
  if (user?.mustChangePassword) redirect("/cambiar-contrasena");
  const { t } = await getT();
  const filtros = leerFiltros(await searchParams);
  const { filas, usuarioId } = await cargarFilasGestor(user);
  return <>
    <PageHeading title={t.gestor.expedientes} />
    <ListaExpedientes filas={ordenarFilas(filtrarFilas(filas, filtros, usuarioId))} filtros={filtros} usuarioId={usuarioId} responsables={responsablesDe(filas)} />
  </>;
}
