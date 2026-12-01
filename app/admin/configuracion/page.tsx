import { requireRole } from "@/lib/auth";
import { getAdminConfiguration } from "@/lib/admin/configuration";
import { MessageBox, PageHeading, Panel } from "@/components/ui";
import { formatoFechaHora } from "@/lib/fechas";
import PlazosGateConfig from "@/components/PlazosGateConfig";
import { getAppMode } from "@/lib/adapters/config";
import { getT } from "@/lib/i18n/servidor";
import type { Idioma } from "@/lib/i18n";

export const instant = false;

function formatBytes(bytes: number | null, tx: (text: string) => string): string {
  if (bytes === null) return tx("No aplica");
  if (bytes < 1024) return `${bytes} bytes`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = units[0];
  for (let index = 1; value >= 1024 && index < units.length; index += 1) {
    value /= 1024;
    unit = units[index];
  }
  return `${value.toFixed(1)} ${unit}`;
}

function formatTimestamp(value: string | null, tx: (text: string) => string): string {
  return value ? formatoFechaHora(value) : tx("Sin registro");
}

function formatServerTime(value: string, idioma: Idioma): string {
  return new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es-MX", {
    timeZone: "America/Hermosillo",
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(value));
}

function Item({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded border border-slate-200 bg-white p-1.5">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">{label}</dt>
      <dd className="mt-1 break-words text-xs font-semibold">{value}</dd>
    </div>
  );
}

export default async function ConfiguracionPage() {
  await requireRole("admin_seguridad");
  const { t, idioma } = await getT();
  const a = t.admin;
  const tx = (text: string) => a[text] ?? text;
  let data;
  try {
    data = getAdminConfiguration();
  } catch (error) {
    console.error("No fue posible consultar la configuración del sistema.", error);
    return <MessageBox tone="error">{tx("No fue posible consultar la configuración del sistema.")}</MessageBox>;
  }
  return (
    <div className="space-y-4">
      <PageHeading title={tx("Configuración")} />
      <PlazosGateConfig modoDemo={getAppMode() === "demo"} />
      <Panel title={tx("Estado del sistema")}>
        <div className="space-y-2">
          <section>
            <h2 className="mb-1 text-sm font-bold">{tx("Servicio y datos")}</h2>
            <dl className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
              <Item label={tx("Modo")} value={tx(data.mode)} />
              <Item label={tx("Versión")} value={data.version} />
              <Item label={tx("Versión del esquema de datos")} value={data.schemaVersion ?? tx("No aplica")} />
              <Item label={tx("Hora del servidor (Hermosillo)")} value={formatServerTime(data.serverTime, idioma)} />
              <Item label={tx("Ubicación de datos")} value={tx(data.storageLocation)} />
              <Item label={tx("Base de datos (SQLite)")} value={formatBytes(data.databaseBytes, tx)} />
              <Item label={tx("Archivos de documentos")} value={formatBytes(data.documentsBytes, tx)} />
            </dl>
          </section>
          <section>
            <h2 className="mb-1 text-sm font-bold">{tx("Correo y Zoho")}</h2>
            <dl className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
              <Item label={tx("Transporte de correo")} value={tx(data.emailTransport)} />
              <Item label={tx("Remitente configurado")} value={tx(data.emailSenderConfigured ? "Sí" : "No")} />
              <Item label={tx("Transporte de Zoho Projects")} value={tx(data.zohoTransport)} />
              <Item label={tx("Último envío correcto")} value={formatTimestamp(data.zohoLastSuccessAt, tx)} />
              <Item label={tx("Envíos fallidos")} value={data.zohoFailed} />
            </dl>
          </section>
          <section>
            <h2 className="mb-1 text-sm font-bold">{tx("Seguridad")}</h2>
            <dl className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
              <Item label={tx("Roles con MFA obligatorio")} value={data.requiredMfaRoles.map(tx).join(", ")} />
              <Item label={tx("Duración de la sesión")} value={`${data.sessionHours} ${tx("horas")}`} />
              <Item label={tx("Contraseña mínima")} value={`${data.minimumPasswordLength} ${tx("caracteres")}`} />
              <Item label={tx("Última rotación MFA")} value={formatTimestamp(data.mfaRotationAt, tx)} />
              <Item label={tx("Último respaldo")} value={formatTimestamp(data.latestBackupAt, tx)} />
              <Item label={tx("Respaldos creados")} value={data.backupCount} />
            </dl>
          </section>
        </div>
      </Panel>
      <MessageBox>{tx("Las credenciales se administran desde Integraciones. Solo se escriben y se guardan cifradas; nunca vuelven a mostrarse.")}</MessageBox>
    </div>
  );
}
