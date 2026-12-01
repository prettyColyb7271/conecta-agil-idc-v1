"use client";

import AppShell from "@/components/AppShell";
import { MessageBox, PageHeading } from "@/components/ui";
import { useSession } from "@/lib/session";
import { useT } from "@/components/useT";

export default function DemoAccount() {
  const session = useSession();
  const { t } = useT();
  const tx = (text: string) => t.admin[text] ?? text;
  return (
    <AppShell role={session?.role ?? "cliente"}>
      <div className="space-y-4">
        <PageHeading title={t.comun.miCuenta} description={tx("Datos personales de contacto.")} />
        <MessageBox tone="warning">{tx("La demo no consulta ni guarda datos personales de cuentas.")}</MessageBox>
      </div>
    </AppShell>
  );
}
