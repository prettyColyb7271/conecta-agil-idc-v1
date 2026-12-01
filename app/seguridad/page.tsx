import AppShell from "@/components/AppShell";
import MfaSetup from "@/components/MfaSetup";
import DemoSecurity from "@/components/DemoSecurity";
import { MessageBox, PageHeading } from "@/components/ui";
import { getCurrentUser, mfaEnabled, mfaRequiredForRole } from "@/lib/auth";
import { getAppMode } from "@/lib/adapters/config";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getT } from "@/lib/i18n/servidor";

export const instant = false;

export default async function SeguridadPage() {
  await connection();
  if (getAppMode() === "demo") {
    return <DemoSecurity />;
  }
  const { t } = await getT();
  const user = await getCurrentUser();
  if (!user) redirect("/api/auth/clear?next=/");
  if (user.mustChangePassword) redirect("/cambiar-contrasena");
  const navigationDisabled = mfaRequiredForRole(user.role) && !mfaEnabled(user.id);
  return (
    <AppShell role={user.role} navigationDisabled={navigationDisabled}>
      <div className="space-y-4">
        <PageHeading title={t.comun.miSeguridad} description={t.admin["Administra la protección de acceso de tu cuenta."]} />
        <MfaSetup required={mfaRequiredForRole(user.role)} />
        <MessageBox>{t.admin["Los eventos de seguridad se registran en la bitácora administrativa sin guardar secretos de autenticación."]}</MessageBox>
      </div>
    </AppShell>
  );
}
