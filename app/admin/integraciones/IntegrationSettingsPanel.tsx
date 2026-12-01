"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageBox, Panel, SmallButton, StatusBadge } from "@/components/ui";
import type { PublicIntegrationConfiguration } from "@/lib/integrations/public-types";
import { ZOHO_CRM_CONTACT_SCOPES } from "@/lib/zoho/scopes";
import { useT } from "@/components/useT";
import { fmt } from "@/lib/i18n";

type ZohoOption = { id: string; name: string };

function settingLabel(setting: PublicIntegrationConfiguration["zoho"]["clientId"], tx: (text: string) => string, idioma: "es" | "en"): string {
  if (setting.source === "platform") {
    const updated = setting.updatedAt
      ? new Intl.DateTimeFormat(idioma === "en" ? "en-US" : "es-MX", {
        timeZone: "America/Hermosillo",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(setting.updatedAt))
      : tx("fecha no disponible");
    return fmt(tx("Configurada en la plataforma el {fecha}{by}"), {
      fecha: updated,
      by: setting.updatedBy ? fmt(tx(" por {nombre}"), { nombre: setting.updatedBy }) : "",
    });
  }
  if (setting.source === "server") return tx("Configurado en el servidor (.env.local)");
  return tx("No configurada");
}

export default function IntegrationSettingsPanel({
  configuration,
  readOnly,
}: {
  configuration: PublicIntegrationConfiguration;
  readOnly: boolean;
}) {
  const { t, idioma } = useT();
  const a = t.admin;
  const tx = useCallback((text: string) => a[text] ?? text, [a]);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [dataCenter, setDataCenter] = useState(configuration.zoho.dataCenter);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [selfClientCode, setSelfClientCode] = useState("");
  const [portals, setPortals] = useState<ZohoOption[]>([]);
  const [projects, setProjects] = useState<ZohoOption[]>([]);
  const [portalId, setPortalId] = useState("");
  const [projectId, setProjectId] = useState("");
  const [resendKey, setResendKey] = useState("");
  const [from, setFrom] = useState(configuration.resend.from ?? "");
  const [testTo, setTestTo] = useState(configuration.resend.testTo ?? "");

  async function post(action: string, values: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/integraciones", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, ...values, ...(mfaCode ? { oneAuthCode: mfaCode } : {}) }),
      });
      const result = await response.json() as Record<string, unknown> & { error?: string; mfaRequired?: boolean };
      if (response.status === 428) {
        setMfaRequired(true);
        setError(tx(result.error ?? "Confirma la operación con OneAuth."));
        return null;
      }
      if (!response.ok) throw new Error(tx(result.error ?? "No fue posible completar la operación."));
      setMfaRequired(false);
      setMfaCode("");
      setNotice(tx("Operación completada."));
      return result;
    } catch (cause) {
      setError(cause instanceof Error ? tx(cause.message) : tx("No fue posible completar la operación."));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function connectZoho() {
    const result = await post("zoho_connect", { clientId, clientSecret, code: selfClientCode, dataCenter });
    if (!result) return;
    setClientId("");
    setClientSecret("");
    setSelfClientCode("");
    setPortals([]);
    setProjects([]);
    router.refresh();
  }

  async function loadPortals() {
    const result = await post("zoho_portals");
    if (result && Array.isArray(result.portals)) {
      setPortals(result.portals as ZohoOption[]);
      setProjects([]);
      setPortalId("");
      setProjectId("");
    }
  }

  async function loadProjects() {
    if (!portalId) {
      setError(tx("Selecciona primero un portal."));
      return;
    }
    const result = await post("zoho_projects", { portalId });
    if (result && Array.isArray(result.projects)) {
      setProjects(result.projects as ZohoOption[]);
      setProjectId("");
    }
  }

  async function testZoho() {
    if (!portalId || !projectId) {
      setError(tx("Selecciona un portal y un proyecto."));
      return;
    }
    const result = await post("zoho_test", { portalId, projectId });
    if (result) {
      setNotice(fmt(tx("Conexión correcta con {portal} / {project}."), { portal: String(result.portal), project: String(result.project) }));
      router.refresh();
    }
  }

  async function saveResend() {
    const result = await post("resend_save", { apiKey: resendKey, from, testTo });
    if (result) {
      setResendKey("");
      router.refresh();
    }
  }

  async function changeTransport(kind: "zoho" | "email", transport: "file" | "api" | "resend") {
    const active = transport !== "file";
    const title = kind === "zoho" ? tx("Zoho Projects real") : "Resend";
    if (active && !window.confirm(fmt(tx("Se activará el envío mediante {title}. ¿Deseas continuar?"), { title }))) return;
    const result = await post(kind === "zoho" ? "zoho_transport" : "resend_transport", {
      transport,
      confirmed: active,
    });
    if (result) router.refresh();
  }

  async function toggleManagerSync() {
    const enabled = !configuration.zoho.managerSyncEnabled;
    if (enabled && !window.confirm(tx("Al activar esta opción, Zoho Projects enviará invitaciones a los correos de Gestores IDC nuevos o reactivados. ¿Continuar?"))) return;
    const result = await post("zoho_manager_sync", { enabled });
    if (result) router.refresh();
  }

  async function toggleCrmSync() {
    const enabled = !configuration.zoho.crmSyncEnabled;
    if (enabled && !window.confirm(tx("Solo enciéndelo cuando IDC apruebe el aviso v0.2. ¿Continuar?"))) return;
    const result = await post("zoho_crm_sync", { enabled });
    if (result) router.refresh();
  }

  async function disconnectZoho() {
    const reason = window.prompt(tx("Motivo:") + " rotacion, mantenimiento, cuenta_desconectada u otro");
    if (!reason) return;
    if (!window.confirm(tx("Se borrarán de la plataforma las credenciales guardadas de Zoho. ¿Continuar?"))) return;
    const result = await post("zoho_disconnect", { reason: reason.trim().toLowerCase(), confirmed: true });
    if (result) {
      setPortals([]);
      setProjects([]);
      setPortalId("");
      setProjectId("");
      router.refresh();
    }
  }

  async function sendTestEmail() {
    if (!window.confirm(fmt(tx("Se enviará un correo de prueba a {destinatario}. ¿Continuar?"), { destinatario: testTo || tx("el destinatario configurado") }))) return;
    const result = await post("resend_test");
    if (result) setNotice(tx("Correo de prueba enviado."));
  }

  async function clearResend() {
    if (!window.confirm(tx("Se quitarán los valores guardados en la plataforma. Los valores del servidor seguirán teniendo prioridad como alternativa. ¿Continuar?"))) return;
    const result = await post("resend_clear", { confirmed: true });
    if (result) router.refresh();
  }

  const confirmedScopes = configuration.zoho.confirmedScopes;
  const isCrmScope = (scope: string) => (ZOHO_CRM_CONTACT_SCOPES as readonly string[]).includes(scope);
  const projectScopes = configuration.zoho.requiredScopes.filter((scope) => !isCrmScope(scope));
  const missingScopes = projectScopes.filter((scope) => !confirmedScopes.includes(scope));

  return (
    <Panel title={tx("Conexiones y credenciales")}>
      {readOnly ? (
        <div className="space-y-4">
          <MessageBox tone="warning">{tx("Modo demostración: configuración local desactivada. No se consultan ni modifican credenciales.")}</MessageBox>
          <section className="space-y-2 rounded border border-slate-200 p-4">
            <h3 className="font-semibold">{tx("Sincronizar Gestores IDC con Zoho Projects")}</h3>
            <MessageBox tone="info">{tx("Disponible en la versión local.")}</MessageBox>
          </section>
          <section className="space-y-2 rounded border border-slate-200 p-4">
            <h3 className="font-semibold">{tx("Sincronizar clientes con Zoho CRM")}</h3>
            <MessageBox tone="info">{tx("Disponible en la versión local.")}</MessageBox>
          </section>
        </div>
      ) : (
        <div className="space-y-5">
          {error && <MessageBox tone="error">{error}</MessageBox>}
          {notice && <MessageBox tone="success">{notice}</MessageBox>}
          {mfaRequired && (
            <label className="block max-w-sm text-sm font-medium">
              {tx("Código OneAuth (válido durante 5 minutos)")}
              <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(event) => setMfaCode(event.target.value)} />
            </label>
          )}

          <section className="space-y-3 rounded border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Zoho Projects</h3>
              <StatusBadge tone={configuration.zoho.transport === "api" ? "positive" : "info"}>
                {tx(configuration.zoho.transport === "api" ? "API activa" : "Archivo")}
              </StatusBadge>
            </div>
            <p className="text-sm text-slate-700">{tx("Los secretos y tokens nunca vuelven a mostrarse. Solo se conserva el token de renovación cifrado.")}</p>
            {configuration.zoho.serverFallbackWarning && (
              <MessageBox tone="warning">{tx("Se borró lo guardado en la plataforma. El servidor todavía tiene credenciales en .env.local; para quitarlas, edítalo en el servidor.")}</MessageBox>
            )}
            <MessageBox tone="warning">{tx("No revoques el token anterior desde Zoho: en un Self Client eso invalida también el nuevo.")}</MessageBox>
            <p className="text-sm text-slate-700">
              {tx("En Zoho Self Client genera un código con estos permisos exactos, pégalo aquí y selecciona después portal y proyecto:")}
              {" "}{projectScopes.join(", ")}.
            </p>
            <p className="text-sm text-slate-700">
              {tx("Solo si activaste Zoho CRM:")} {ZOHO_CRM_CONTACT_SCOPES.join(", ")}.
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-sm font-medium">{tx("Client ID")}
                <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={clientId} onChange={(event) => setClientId(event.target.value)} autoComplete="off" />
                <span className="mt-1 block text-xs text-slate-600">{settingLabel(configuration.zoho.clientId, tx, idioma)}</span>
              </label>
              <label className="text-sm font-medium">{tx("Client Secret")}
                <input type="password" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={clientSecret} onChange={(event) => setClientSecret(event.target.value)} autoComplete="new-password" />
                <span className="mt-1 block text-xs text-slate-600">{settingLabel(configuration.zoho.clientSecret, tx, idioma)}</span>
              </label>
              <label className="text-sm font-medium">{tx("Código de autorización del Self Client")}
                <input type="password" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={selfClientCode} onChange={(event) => setSelfClientCode(event.target.value)} autoComplete="off" />
              </label>
              <label className="text-sm font-medium">{tx("Centro de datos")}
                <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={dataCenter} onChange={(event) => setDataCenter(event.target.value)}>
                  {["com", "eu", "in", "au", "jp", "ca", "sa"].map((item) => <option key={item} value={item}>{item.toUpperCase()}</option>)}
                </select>
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <SmallButton onClick={() => void connectZoho()} disabled={busy}>{busy ? tx("Conectando…") : tx("Conectar o reconectar")}</SmallButton>
              <SmallButton onClick={() => void disconnectZoho()} disabled={busy}>{tx("Desconectar Zoho")}</SmallButton>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <label className="text-sm font-medium">{tx("Portal")}
                <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={portalId} onChange={(event) => { setPortalId(event.target.value); setProjects([]); setProjectId(""); }}>
                  <option value="">{tx("Selecciona un portal")}</option>
                  {portals.map((portal) => <option key={portal.id} value={portal.id}>{portal.name}</option>)}
                </select>
              </label>
              <div className="flex items-end"><SmallButton onClick={() => void loadPortals()} disabled={busy || !configuration.zoho.refreshToken.configured}>{tx("Detectar portales")}</SmallButton></div>
              <div className="flex items-end"><SmallButton onClick={() => void loadProjects()} disabled={busy || !portalId}>{tx("Detectar proyectos")}</SmallButton></div>
              <label className="text-sm font-medium md:col-span-2">{tx("Proyecto")}
                <select className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
                  <option value="">{tx("Selecciona un proyecto")}</option>
                  {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
                </select>
              </label>
              <div className="flex items-end"><SmallButton onClick={() => void testZoho()} disabled={busy || !portalId || !projectId}>{tx("Probar conexión y guardar")}</SmallButton></div>
            </div>
            {configuration.zoho.portal && configuration.zoho.project && (
              <p className="text-sm">{fmt(tx("Conectado: {portal} / {project} ({portalId}, {projectId})."), {
                portal: configuration.zoho.portal.name ?? "",
                project: configuration.zoho.project.name ?? "",
                portalId: configuration.zoho.portal.id ?? "",
                projectId: configuration.zoho.project.id ?? "",
              })}</p>
            )}
            <div className="rounded bg-slate-50 p-3 text-sm">
              <p className="font-medium">{tx("Permisos de Zoho")}</p>
              {configuration.zoho.scopeStatus === "server_only" && (
                <p className="text-slate-600">{tx("Configurado en el servidor (.env.local). Para administrarlo desde aquí, reconecta Zoho.")}</p>
              )}
              {configuration.zoho.scopeStatus === "not_configured" && <p className="text-slate-600">{tx("Conecta Zoho para revisar los permisos.")}</p>}
              {configuration.zoho.scopeStatus === "unreported" && <p className="text-slate-600">{tx("Zoho no informó los permisos. Prueba la conexión del proyecto para confirmarlos.")}</p>}
              {configuration.zoho.scopeStatus === "tested" && <p className="text-slate-600">{tx("Zoho no informó los permisos; se confirmaron al probar la conexión.")}</p>}
              {configuration.zoho.scopeStatus === "reported" && (
                <>
                  {configuration.zoho.scopes.length ? (
                    <ul className="list-inside list-disc">{configuration.zoho.scopes.map((scope) => <li key={scope}>{scope}</li>)}</ul>
                  ) : <p className="text-slate-600">{tx("Zoho informó que no concedió permisos.")}</p>}
                  {missingScopes.length > 0 && <p className="mt-1 text-red-800">{tx("Faltan:")} {missingScopes.join(", ")}</p>}
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SmallButton
                onClick={() => void changeTransport("zoho", configuration.zoho.transport === "api" ? "file" : "api")}
                disabled={busy || (configuration.zoho.transport !== "api" && !configuration.zoho.canEnableApi)}
              >
                {tx(configuration.zoho.transport === "api" ? "Volver a Archivo" : "Activar API")}
              </SmallButton>
              <span className="text-xs text-slate-600">{tx("El modo API requiere probar el proyecto y confirmar los permisos necesarios.")}</span>
            </div>
            <section id="a11-zoho-manager-sync" className="space-y-3 rounded border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold">{tx("Sincronizar Gestores IDC con Zoho Projects")}</h4>
                <StatusBadge tone={configuration.zoho.managerSyncEnabled ? "positive" : "info"}>
                  {tx(configuration.zoho.managerSyncEnabled ? "Activada" : "Apagada")}
                </StatusBadge>
              </div>
              <p className="text-sm text-slate-700">
                {tx("Al activarla, las altas y reactivaciones de Gestores IDC invitan al correo de la cuenta en el proyecto seleccionado. Al dar de baja, se quita al Gestor del proyecto.")}
              </p>
              {!configuration.zoho.canEnableManagerSync && (
                <MessageBox tone="warning">{tx("Faltan permisos: reconecta Zoho")}</MessageBox>
              )}
              {configuration.zoho.transport !== "api" && (
                <p className="text-sm text-slate-600">{tx("Activa primero el transporte API de Zoho.")}</p>
              )}
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={configuration.zoho.managerSyncEnabled}
                  onChange={() => void toggleManagerSync()}
                  disabled={busy || (!configuration.zoho.managerSyncEnabled && (
                    !configuration.zoho.canEnableManagerSync || configuration.zoho.transport !== "api"
                  ))}
                />
                {tx("Sincronizar Gestores IDC con Zoho Projects")}
              </label>
            </section>
            <section id="a12-zoho-crm-sync" className="space-y-3 rounded border border-slate-200 bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-semibold">{tx("Sincronizar clientes con Zoho CRM")}</h4>
                <StatusBadge tone={configuration.zoho.crmSyncEnabled ? "positive" : "info"}>
                  {tx(configuration.zoho.crmSyncEnabled ? "Activada" : "Apagada")}
                </StatusBadge>
              </div>
              <MessageBox tone="warning">{tx("Solo enciéndelo cuando IDC apruebe el aviso v0.2.")}</MessageBox>
              <p className="text-sm text-slate-700">{tx("Permisos de CRM:")} {ZOHO_CRM_CONTACT_SCOPES.join(", ")} · {tx(configuration.zoho.canEnableCrmSync ? "Confirmados" : "No confirmados")}</p>
              {!configuration.zoho.canEnableCrmSync && <MessageBox tone="warning">{tx("Faltan permisos: reconecta Zoho")}</MessageBox>}
              {configuration.zoho.transport !== "api" && <p className="text-sm text-slate-600">{tx("Activa primero el transporte API de Zoho.")}</p>}
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={configuration.zoho.crmSyncEnabled} onChange={() => void toggleCrmSync()}
                  disabled={busy || (!configuration.zoho.crmSyncEnabled && (!configuration.zoho.canEnableCrmSync || configuration.zoho.transport !== "api"))} />
                {tx("Sincronizar clientes con Zoho CRM")}
              </label>
            </section>
          </section>

          <section className="space-y-3 rounded border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Resend</h3>
              <StatusBadge tone={configuration.resend.transport === "resend" ? "positive" : "info"}>
                {tx(configuration.resend.transport === "resend" ? "Resend activo" : "Archivo")}
              </StatusBadge>
            </div>
            <p className="text-sm text-slate-700">{tx("La clave se guarda cifrada; no se vuelve a mostrar. La prueba envía un correo al destinatario configurado.")}</p>
            {configuration.resend.serverFallbackWarning && (
              <MessageBox tone="warning">{tx("Se borró lo guardado en la plataforma. El servidor todavía tiene credenciales en .env.local; para quitarlas, edítalo en el servidor.")}</MessageBox>
            )}
            <MessageBox tone="info">{tx("Mientras no haya un dominio verificado en Resend, solo se entrega al correo de la cuenta de Resend.")}</MessageBox>
            <div className="grid gap-3 md:grid-cols-3">
              <label className="text-sm font-medium">{tx("Nueva clave API")}
                <input type="password" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={resendKey} onChange={(event) => setResendKey(event.target.value)} autoComplete="new-password" />
                <span className="mt-1 block text-xs text-slate-600">{settingLabel(configuration.resend.apiKey, tx, idioma)}</span>
              </label>
              <label className="text-sm font-medium">{tx("Remitente")}
                <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" placeholder={tx("Conecta Ágil <avisos@ejemplo.mx>")} value={from} onChange={(event) => setFrom(event.target.value)} />
              </label>
              <label className="text-sm font-medium">{tx("Correo de prueba")}
                <input type="email" className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={testTo} onChange={(event) => setTestTo(event.target.value)} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <SmallButton onClick={() => void saveResend()} disabled={busy}>{tx("Guardar configuración")}</SmallButton>
              <SmallButton onClick={() => void sendTestEmail()} disabled={busy || !configuration.resend.apiKey.configured}>{tx("Enviar correo de prueba")}</SmallButton>
              <SmallButton onClick={() => void clearResend()} disabled={busy}>{tx("Limpiar configuración de plataforma")}</SmallButton>
              <SmallButton onClick={() => void changeTransport("email", configuration.resend.transport === "resend" ? "file" : "resend")} disabled={busy}>
                {tx(configuration.resend.transport === "resend" ? "Volver a Archivo" : "Activar Resend")}
              </SmallButton>
            </div>
          </section>
        </div>
      )}
    </Panel>
  );
}
