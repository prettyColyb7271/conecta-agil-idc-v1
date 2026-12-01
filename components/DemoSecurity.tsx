"use client";

import AppShell from "@/components/AppShell";
import { MessageBox, PageHeading, Panel, StatusBadge } from "@/components/ui";
import { ROLE_LABEL } from "@/data/mock";
import { useSession } from "@/lib/session";
import { useT } from "@/components/useT";

export default function DemoSecurity() {
  const session = useSession();
  const role = session?.role ?? "cliente";
  const { t } = useT();
  const tx = (text: string) => t.admin[text] ?? text;
  const labels = {
    cliente: t.glosario.cliente,
    gestor_tramites_cfe: t.glosario.gestor,
    coordinador_idc: t.glosario.gestor,
    admin_seguridad: t.glosario.adminSeguridad,
  };
  return (
    <AppShell role={role}>
      <div className="space-y-4">
        <PageHeading
          title={t.comun.miSeguridad}
          description={tx("Panel demostrativo; no consulta ni modifica la base local.")}
          badge={<StatusBadge tone="info">{tx("Ejemplo")}</StatusBadge>}
        />
        <Panel title={tx("Estado de autenticación")}>
          <p>{tx("Perfil")}: {labels[role] ?? ROLE_LABEL[role]}.</p>
          <MessageBox tone="warning">{tx("No se muestra ningún QR, secreto ni código de respaldo en el modo demo.")}</MessageBox>
        </Panel>
      </div>
    </AppShell>
  );
}
