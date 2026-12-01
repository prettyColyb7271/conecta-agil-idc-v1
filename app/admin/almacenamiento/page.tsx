import { requireRole } from "@/lib/auth";
import { getAppMode } from "@/lib/adapters/config";
import { getStorageOverview } from "@/lib/storage/local";
import { PageHeading, MessageBox } from "@/components/ui";
import StoragePanel from "./StoragePanel";
import type { StorageOverview } from "@/lib/storage/local";
import { getT } from "@/lib/i18n/servidor";

export const instant = false;

export default async function AlmacenamientoPage() {
  await requireRole("admin_seguridad");
  const { t } = await getT();
  const tx = (text: string) => t.admin[text] ?? text;
  if (getAppMode() === "demo") {
    return (
      <div className="space-y-4">
        <PageHeading title={tx("Almacenamiento")} description={tx("Consulta y resguardo de los datos locales.")} />
        <StoragePanel initialData={null} readOnly />
      </div>
    );
  }
  let data: StorageOverview;
  try {
    data = await getStorageOverview();
  } catch {
    console.error("No fue posible consultar el almacenamiento local.");
    return <MessageBox tone="error">{tx("No fue posible consultar el almacenamiento local.")}</MessageBox>;
  }
  return (
    <div className="space-y-4">
      <PageHeading title={tx("Almacenamiento")} description={tx("Consulta y resguardo de los datos locales.")} />
      <StoragePanel initialData={data} />
    </div>
  );
}
