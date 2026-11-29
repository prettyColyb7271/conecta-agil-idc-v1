"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { Dot, EmptyState, MessageBox, MetricCard, PageHeading, Panel, SmallButton, StatusBadge } from "@/components/ui";
import { EstadoUsuario, ROLE_LABEL, Role, usuariosIniciales } from "@/data/mock";
import { formatoFechaHora } from "@/lib/fechas";
import RecoveryPanel from "@/components/RecoveryPanel";
import ContactRevealGroup from "@/components/ContactRevealGroup";

const GRUPOS: { rol: Role; titulo: string }[] = [
  { rol: "cliente", titulo: "Clientes" },
  { rol: "coordinador_idc", titulo: "Gestor IDC" },
];
const DOT = { pendiente: "riesgo", activo: "entiempo", bloqueado: "atrasado", baja: "atrasado" } as const;
const LABEL: Record<EstadoUsuario, string> = { pendiente: "Pendiente de revisión", activo: "Activo", bloqueado: "Bloqueado", baja: "De baja" };

type AdminUser = {
  id: string;
  email: string;
  display_name: string;
  apellidos: string | null;
  telefono_contacto: string | null;
  role: Role;
  status: EstadoUsuario;
  last_login_at: string | null;
  responsible_count: number;
  must_change_password: number;
  mfa_enabled: number;
  mfa_required: boolean;
  is_self: boolean;
  zoho_sync_status: "sincronizado" | "pendiente" | "error" | "no_aplica";
  zoho_sync_last_error: string | null;
  crm_sync_status: "sincronizado" | "pendiente" | "error" | "no_aplica";
  crm_sync_last_error: string | null;
  crm_synced_at: string | null;
};
type RegistrationRequest = { id: string; email: string; display_name: string; requested_role: Role; created_at: string };
type UserSummary = { active: number; blocked: number; pending: number; deactivated: number; mfaPending: number };
type AccountAccess = {
  sessions: Array<{ id: string; created_at: string; last_seen_at: string; expires_at: string }>;
  events: Array<{ id: string; event: string; createdAt: string; ip: string | null }>;
};

const ROLE_PERMISSIONS: Array<{ role: Role; can: string; cannot: string }> = [
  { role: "cliente", can: "Consultar sus expedientes, capturar datos y aportar documentos.", cannot: "Ver otros expedientes, comentarios internos ni validar requisitos." },
  { role: "coordinador_idc", can: "Revisar documentos, observar y validar requisitos, cerrar Gates según la separación de funciones, generar formatos, registrar eventos de CFE y atender la recuperación de clientes.", cannot: "Gestionar cuentas que no sean clientes, llaves, secretos ni configuración de seguridad; validar lo que él mismo subió cuando lo impide la regla de cuatro ojos." },
  { role: "admin_seguridad", can: "Administrar cuentas, sesiones, recuperación, MFA, auditoría e integraciones.", cannot: "Ver documentos de expedientes, fijar contraseñas o validar Gates." },
  { role: "gestor_tramites_cfe", can: "Rol histórico deshabilitado.", cannot: "No tiene acceso operativo." },
];
const ZOHO_SYNC_LABEL: Record<AdminUser["zoho_sync_status"], string> = {
  sincronizado: "Sincronizado",
  pendiente: "Pendiente",
  error: "Error",
  no_aplica: "No aplica",
};

export default function AdminUsuarios({ mode, role }: { mode: "demo" | "local"; role: Role | null }) {
  const usuarios = mode === "demo" ? usuariosIniciales : [];
  const [localUsers, setLocalUsers] = useState<AdminUser[]>([]);
  const [summary, setSummary] = useState<UserSummary | null>(null);
  const [zohoSyncEnabled, setZohoSyncEnabled] = useState(false);
  const [crmSyncEnabled, setCrmSyncEnabled] = useState(false);
  const [search, setSearch] = useState("");
  const [requests, setRequests] = useState<RegistrationRequest[]>([]);
  const [newManager, setNewManager] = useState({ displayName: "", apellidos: "", email: "" });
  const [newAccount, setNewAccount] = useState({
    role: "cliente" as "cliente" | "admin_seguridad",
    displayName: "",
    apellidos: "",
    email: "",
    telefonoContacto: "",
  });
  const [managerMessage, setManagerMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [accountMessage, setAccountMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [setupUrl, setSetupUrl] = useState("");
  const [loading, setLoading] = useState(mode === "local" && Boolean(role));
  const [error, setError] = useState(mode === "local" && !role ? "No se pudo identificar la sesión administrativa." : "");
  const [success, setSuccess] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [mfaPendingOnly, setMfaPendingOnly] = useState(false);
  const [deactivationTarget, setDeactivationTarget] = useState<AdminUser | null>(null);
  const [deactivationReason, setDeactivationReason] = useState("");
  const [reassignToId, setReassignToId] = useState("");
  const [accessTarget, setAccessTarget] = useState<AdminUser | null>(null);
  const [accessData, setAccessData] = useState<AccountAccess | null>(null);
  const [accessLoading, setAccessLoading] = useState(false);
  const [accessError, setAccessError] = useState("");
  const [editTarget, setEditTarget] = useState<AdminUser | null>(null);
  const [editName, setEditName] = useState("");
  const [editSurname, setEditSurname] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editSurnameEnabled, setEditSurnameEnabled] = useState(false);
  const [editPhoneEnabled, setEditPhoneEnabled] = useState(false);
  const [editMessage, setEditMessage] = useState("");
  const isLocal = mode === "local";

  useEffect(() => {
    if (!isLocal || !role) return;
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const endpoint = role === "admin_seguridad" ? "/api/admin/users" : "/api/coordinator/requests";
        const response = await fetch(endpoint, { signal: controller.signal });
        const data = await response.json() as { users?: AdminUser[]; requests?: RegistrationRequest[]; summary?: UserSummary; zohoSyncEnabled?: boolean; crmSyncEnabled?: boolean; error?: string };
        if (!response.ok) throw new Error(data.error ?? "No se pudieron cargar las cuentas.");
        if (data.users) setLocalUsers(data.users);
        if (data.summary) setSummary(data.summary);
        if (typeof data.zohoSyncEnabled === "boolean") setZohoSyncEnabled(data.zohoSyncEnabled);
        if (typeof data.crmSyncEnabled === "boolean") setCrmSyncEnabled(data.crmSyncEnabled);
        if (data.requests) setRequests(data.requests);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No se pudieron cargar las cuentas.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [isLocal, role]);

  async function refreshUsers() {
    const response = await fetch("/api/admin/users");
    const data = await response.json() as { users?: AdminUser[]; summary?: UserSummary; zohoSyncEnabled?: boolean; crmSyncEnabled?: boolean; error?: string };
    if (!response.ok || !data.users) throw new Error(data.error ?? "No se pudo actualizar la lista de cuentas.");
    setLocalUsers(data.users);
    if (data.summary) setSummary(data.summary);
    if (typeof data.zohoSyncEnabled === "boolean") setZohoSyncEnabled(data.zohoSyncEnabled);
    if (typeof data.crmSyncEnabled === "boolean") setCrmSyncEnabled(data.crmSyncEnabled);
  }

  async function postAdminAction(payload: Record<string, unknown>) {
    const send = async (body: Record<string, unknown>) => {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json() as { error?: string; setupUrl?: string; expiresAt?: string; mfaRequired?: boolean };
      return { response, data };
    };
    let result = await send(payload);
    if (result.response.status === 428 && result.data.mfaRequired) {
      const code = window.prompt("Ingresa tu código OneAuth para continuar.")?.trim();
      if (!code) throw new Error("Se requiere validar OneAuth para continuar.");
      result = await send({ ...payload, code });
    }
    if (!result.response.ok) throw new Error(result.data.error ?? "No fue posible completar la acción.");
    return result.data;
  }

  async function decide(requestId: string, action: "approve" | "reject") {
    const reason = action === "reject" ? window.prompt("Motivo obligatorio del rechazo:")?.trim() : undefined;
    if (action === "reject" && !reason) return;
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/coordinator/requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ requestId, action, reason }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "No fue posible actualizar la solicitud.");
      setRequests((current) => current.filter((request) => request.id !== requestId));
      setSuccess(action === "approve" ? "Solicitud aprobada." : "Solicitud rechazada.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible actualizar la solicitud.");
    }
  }

  async function change(userId: string, action: "block" | "unblock" | "revoke" | "reset_password" | "reset_client_password" | "disable_mfa" | "deactivate" | "reactivate" | "sync_zoho" | "sync_crm", reasonOverride?: string, reassignOverride?: string) {
    const reason = action === "disable_mfa" ? window.prompt("Motivo obligatorio para desvincular MFA:")?.trim() : undefined;
    const reasonToSend = action === "deactivate" ? reasonOverride : reason;
    if ((action === "disable_mfa" && !reason) || (action === "deactivate" && !reasonToSend)) return;
    setError("");
    setSuccess("");
    try {
      const send = async (code?: string) => {
        const response = await fetch("/api/admin/users", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ userId, action, reason: reasonToSend, reassignToId: reassignOverride, code }),
        });
        const data = await response.json() as { error?: string; setupUrl?: string; unassignedCount?: number; mfaRequired?: boolean };
        return { response, data };
      };
      let result = await send();
      if (result.response.status === 428 && result.data.mfaRequired) {
        const code = window.prompt("Ingresa tu código OneAuth para continuar.")?.trim();
        if (!code) throw new Error("Se requiere validar OneAuth para continuar.");
        result = await send(code);
      }
      const { response, data } = result;
      if (!response.ok) throw new Error(data.error ?? "No fue posible actualizar la cuenta.");
      if ((action === "reset_password" || action === "reset_client_password") && data.setupUrl) {
        setSetupUrl(data.setupUrl);
        setSuccess("Enlace de definición generado. Entrégalo a la persona titular; vence en 24 horas y solo puede usarse una vez.");
      } else if (action === "block" && data.unassignedCount) {
        setSuccess(`${data.unassignedCount} expediente(s) quedó(aron) sin responsable activo; se notificó a los demás Gestores IDC.`);
      } else if (action === "deactivate") {
        setSuccess("Cuenta dada de baja; el historial y los expedientes se conservaron.");
        setDeactivationTarget(null);
        setDeactivationReason("");
        setReassignToId("");
      } else if (action === "reactivate") {
        setSuccess("Cuenta reactivada.");
      } else if (action === "sync_zoho" || action === "sync_crm") {
        setSuccess("Sincronización de Zoho en cola.");
      } else {
        setSuccess("Cuenta actualizada.");
      }
      await refreshUsers();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible actualizar la cuenta.");
    }
  }

  async function createManager(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setManagerMessage(null);
    setSetupUrl("");
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "create_gestor", displayName: newManager.displayName, apellidos: newManager.apellidos, email: newManager.email }),
      });
      const data = await response.json() as { error?: string; setupUrl?: string };
      if (!response.ok) throw new Error(data.error ?? "No fue posible crear el Gestor IDC.");
      setNewManager({ displayName: "", apellidos: "", email: "" });
      setSetupUrl(data.setupUrl ?? "");
      setManagerMessage({ tone: "success", text: "Gestor IDC creado. Entrega el enlace de un solo uso; vence en 24 horas." });
      await refreshUsers();
    } catch (cause) {
      setManagerMessage({ tone: "error", text: cause instanceof Error ? cause.message : "No fue posible crear el Gestor IDC." });
    }
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountMessage(null);
    setSetupUrl("");
    try {
      const data = await postAdminAction({
        action: "create_account",
        role: newAccount.role,
        displayName: newAccount.displayName,
        apellidos: newAccount.apellidos,
        email: newAccount.email,
        telefonoContacto: newAccount.telefonoContacto,
      });
      setNewAccount({ role: newAccount.role, displayName: "", apellidos: "", email: "", telefonoContacto: "" });
      setSetupUrl(data.setupUrl ?? "");
      setAccountMessage({
        tone: "success",
        text: newAccount.role === "cliente"
          ? "Cliente creado. Entrega el enlace de un solo uso; vence en 24 horas."
          : "Administrador de respaldo creado. Debe configurar OneAuth antes de administrar cuentas.",
      });
      await refreshUsers();
    } catch (cause) {
      setAccountMessage({ tone: "error", text: cause instanceof Error ? cause.message : "No fue posible crear la cuenta." });
    }
  }

  async function exportAccountsCsv() {
    const params = new URLSearchParams({ format: "csv" });
    if (roleFilter) params.set("role", roleFilter);
    if (statusFilter) params.set("status", statusFilter);
    if (mfaPendingOnly) params.set("mfaPending", "1");
    try {
      const response = await fetch(`/api/admin/users?${params}`);
      if (!response.ok) {
        const data = await response.json() as { error?: string };
        throw new Error(data.error ?? "No se pudo exportar las cuentas.");
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "cuentas.csv";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo exportar las cuentas.");
    }
  }

  async function openAccess(user: AdminUser) {
    setAccessTarget(user);
    setAccessData(null);
    setAccessError("");
    setAccessLoading(true);
    try {
      const response = await fetch(`/api/admin/users/access?userId=${encodeURIComponent(user.id)}`);
      const data = await response.json() as AccountAccess & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudieron cargar los accesos.");
      setAccessData(data);
    } catch (cause) {
      setAccessError(cause instanceof Error ? cause.message : "No se pudieron cargar los accesos.");
    } finally {
      setAccessLoading(false);
    }
  }

  async function closeSession(sessionId: string) {
    if (!accessTarget) return;
    setAccessError("");
    try {
      const response = await fetch("/api/admin/users/access", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId: accessTarget.id, sessionId }),
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo cerrar la sesión.");
      await openAccess(accessTarget);
    } catch (cause) {
      setAccessError(cause instanceof Error ? cause.message : "No se pudo cerrar la sesión.");
    }
  }

  function beginEdit(user: AdminUser) {
    setEditTarget(user);
    setEditName(user.display_name);
    setEditSurname("");
    setEditPhone("");
    setEditSurnameEnabled(false);
    setEditPhoneEnabled(false);
    setEditMessage("");
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editTarget) return;
    const payload: Record<string, unknown> = {
      action: "update_profile",
      userId: editTarget.id,
    };
    if (editName.trim() !== editTarget.display_name) payload.displayName = editName;
    if (editSurnameEnabled) payload.apellidos = editSurname;
    if (editPhoneEnabled) payload.telefonoContacto = editPhone;
    setEditMessage("");
    try {
      await postAdminAction(payload);
      setEditTarget(null);
      setSuccess("Datos de cuenta actualizados; la bitácora registra solo los campos, no sus valores.");
      await refreshUsers();
    } catch (cause) {
      setEditMessage(cause instanceof Error ? cause.message : "No fue posible actualizar los datos.");
    }
  }

  if (isLocal && role === "coordinador_idc") {
    return (
      <div className="space-y-4">
        <PageHeading title="Solicitudes de registro" description="Revisa y responde las solicitudes pendientes." />
        <RecoveryPanel mode={mode} showHeading={false} />
        {error && <MessageBox tone="error">{error}</MessageBox>}
        {success && <MessageBox tone="success">{success}</MessageBox>}
        <Panel title="Solicitudes de registro">
          {loading ? <MessageBox>Cargando solicitudes…</MessageBox> : requests.length ? (
            <ul className="space-y-2">
              {requests.map((request) => (
                <li key={request.id} className="flex flex-wrap items-center justify-between gap-3 rounded bg-white p-3 text-sm">
                  <span><strong>{request.display_name}</strong><span className="ml-2 text-slate-600">{request.email}</span></span>
                  <span className="flex gap-2">
                    <SmallButton onClick={() => void decide(request.id, "approve")}>Aprobar</SmallButton>
                    <SmallButton onClick={() => void decide(request.id, "reject")}>Rechazar</SmallButton>
                  </span>
                </li>
              ))}
            </ul>
          ) : <EmptyState>No hay solicitudes pendientes.</EmptyState>}
        </Panel>
      </div>
    );
  }

  if (isLocal && role === "admin_seguridad") {
    const normalizedSearch = search.trim().toLocaleLowerCase("es-MX");
    const activeAdminCount = localUsers.filter((user) => user.role === "admin_seguridad" && user.status === "activo").length;
    const filteredUsers = localUsers.filter((user) =>
      `${user.display_name} ${user.apellidos ?? ""} ${user.email}`.toLocaleLowerCase("es-MX").includes(normalizedSearch),
    ).filter((user) =>
      (!roleFilter || user.role === roleFilter) &&
      (!statusFilter || user.status === statusFilter) &&
      (!mfaPendingOnly || (user.mfa_required && !user.mfa_enabled)),
    );
    return (
      <div className="space-y-4">
        <PageHeading title="Cuentas" description="Administra usuarios, accesos, recuperación y MFA." />
        <MessageBox>
          Para cambiar el rol de una persona, da de baja la cuenta (con reasignación si aplica) y crea una nueva con el rol correcto. El historial de ambas se conserva.
        </MessageBox>
        {loading && <MessageBox>Cargando cuentas…</MessageBox>}
        {error && <MessageBox tone="error">{error}</MessageBox>}
        {success && <MessageBox tone="success">{success}</MessageBox>}
        {setupUrl && <MessageBox tone="warning">Enlace de un solo uso (vence en 24 horas): <span className="break-all font-semibold">{setupUrl}</span></MessageBox>}
        {!zohoSyncEnabled && <MessageBox tone="info">La sincronización con Zoho Projects está apagada. Actívala en Integraciones para habilitar las invitaciones.</MessageBox>}
        <div id="a10b-account-counters" className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <MetricCard label="Cuentas activas" value={summary?.active ?? "—"} />
          <MetricCard label="Cuentas bloqueadas" value={summary?.blocked ?? "—"} />
          <MetricCard label="Pendientes de revisión" value={summary?.pending ?? "—"} />
          <MetricCard label="De baja" value={summary?.deactivated ?? "—"} />
          <MetricCard label="MFA pendiente (roles obligatorios)" value={summary?.mfaPending ?? "—"} />
        </div>
        <div id="a10b-role-permissions">
          <Panel title="Roles y permisos">
            <p className="mb-3 text-sm">Los permisos están definidos en el código y se aplican en el servidor. Esta matriz es de solo lectura; no hay interruptores ni cambio de rol.</p>
            <div className="grid gap-3 md:grid-cols-2">
              {ROLE_PERMISSIONS.map((item) => (
                <article key={item.role} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
                  <h3 className="font-bold">{ROLE_LABEL[item.role]}</h3>
                  <p className="mt-2"><strong>Puede:</strong> {item.can}</p>
                  <p className="mt-1"><strong>No puede:</strong> {item.cannot}</p>
                </article>
              ))}
            </div>
          </Panel>
        </div>
        <div id="a10b-create-manager">
          <Panel title="Alta de Gestor IDC">
            <form onSubmit={createManager} className="grid gap-3 rounded-lg bg-white p-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-sm font-semibold">Nombre(s)
                <input required value={newManager.displayName} onChange={(event) => setNewManager({ ...newManager, displayName: event.target.value })} className="mt-1 w-full rounded border p-2 font-normal" />
              </label>
              <label className="text-sm font-semibold">Apellidos
                <input value={newManager.apellidos} onChange={(event) => setNewManager({ ...newManager, apellidos: event.target.value })} className="mt-1 w-full rounded border p-2 font-normal" />
              </label>
              <label className="text-sm font-semibold">Correo
                <input required type="email" value={newManager.email} onChange={(event) => setNewManager({ ...newManager, email: event.target.value })} className="mt-1 w-full rounded border p-2 font-normal" />
              </label>
              <div className="self-end"><SmallButton type="submit">Crear Gestor IDC</SmallButton></div>
              {managerMessage && <div className="sm:col-span-2 lg:col-span-3"><MessageBox tone={managerMessage.tone}>{managerMessage.text}</MessageBox></div>}
            </form>
          </Panel>
        </div>
        <div id="a10b-create-account">
          <Panel title="Alta de Cliente o administrador de respaldo">
            <p className="mb-3 text-sm text-slate-700">
              El enlace permite definir una contraseña una sola vez y vence en 24 horas. Los administradores de respaldo deben configurar su propio OneAuth antes de administrar cuentas; máximo 3 administradores activos ({activeAdminCount}/3).
            </p>
            <form onSubmit={createAccount} className="grid gap-3 rounded-lg bg-white p-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-sm font-semibold">Rol
                <select value={newAccount.role} onChange={(event) => setNewAccount({ ...newAccount, role: event.target.value as "cliente" | "admin_seguridad" })} className="mt-1 w-full rounded border p-2 font-normal">
                  <option value="cliente">Cliente</option>
                  <option value="admin_seguridad">Administrador de respaldo</option>
                </select>
              </label>
              <label className="text-sm font-semibold">Nombre(s)
                <input required maxLength={100} value={newAccount.displayName} onChange={(event) => setNewAccount({ ...newAccount, displayName: event.target.value })} className="mt-1 w-full rounded border p-2 font-normal" />
              </label>
              <label className="text-sm font-semibold">Apellidos
                <input maxLength={120} value={newAccount.apellidos} onChange={(event) => setNewAccount({ ...newAccount, apellidos: event.target.value })} className="mt-1 w-full rounded border p-2 font-normal" />
              </label>
              <label className="text-sm font-semibold">Correo
                <input required type="email" value={newAccount.email} onChange={(event) => setNewAccount({ ...newAccount, email: event.target.value })} className="mt-1 w-full rounded border p-2 font-normal" />
              </label>
              <label className="text-sm font-semibold">Teléfono (opcional)
                <input type="tel" maxLength={40} value={newAccount.telefonoContacto} onChange={(event) => setNewAccount({ ...newAccount, telefonoContacto: event.target.value })} className="mt-1 w-full rounded border p-2 font-normal" />
              </label>
              <div className="self-end">
                <SmallButton type="submit" disabled={newAccount.role === "admin_seguridad" && activeAdminCount >= 3}>
                  Crear {newAccount.role === "cliente" ? "Cliente" : "administrador de respaldo"}
                </SmallButton>
              </div>
              {accountMessage && <div className="sm:col-span-2 lg:col-span-3"><MessageBox tone={accountMessage.tone}>{accountMessage.text}</MessageBox></div>}
            </form>
          </Panel>
        </div>
        <div id="a10b-account-list">
        <Panel title="Cuentas locales">
          <div className="mb-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <label className="text-sm font-semibold">Buscar por nombre o correo
              <input value={search} onChange={(event) => setSearch(event.target.value)} className="mt-1 w-full rounded border bg-white p-2 font-normal" />
            </label>
            <label className="text-sm font-semibold">Rol
              <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} className="mt-1 w-full rounded border bg-white p-2 font-normal">
                <option value="">Todos</option>
                {Object.entries(ROLE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold">Estado
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="mt-1 w-full rounded border bg-white p-2 font-normal">
                <option value="">Todos</option>
                <option value="pendiente">Pendiente de revisión</option>
                <option value="activo">Activo</option>
                <option value="bloqueado">Bloqueado</option>
                <option value="baja">De baja</option>
              </select>
            </label>
            <label className="flex items-end gap-2 text-sm font-semibold">
              <input type="checkbox" checked={mfaPendingOnly} onChange={(event) => setMfaPendingOnly(event.target.checked)} />
              MFA pendiente
            </label>
            <div className="flex items-end">
              <SmallButton onClick={() => void exportAccountsCsv()}>Exportar CSV enmascarado</SmallButton>
            </div>
          </div>
          {loading ? <EmptyState>Cargando cuentas…</EmptyState> : filteredUsers.length ? (
            <ul className="space-y-2">
              {filteredUsers.map((user) => (
                <li key={user.id} className="min-w-0 rounded-lg bg-white p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words font-bold">{user.display_name}</p>
                      <ContactRevealGroup userId={user.id} values={[
                        { field: "apellidos", label: "Apellidos", masked: user.apellidos ?? "No capturados" },
                        { field: "email", label: "Correo", masked: user.email },
                        { field: "telefono_contacto", label: "Teléfono", masked: user.telefono_contacto ?? "No capturado" },
                      ]} />
                      <p className="mt-1 text-xs text-slate-600">
                        {ROLE_LABEL[user.role]} · Último acceso: {user.last_login_at ? formatoFechaHora(user.last_login_at) : "Nunca"}
                        {user.role === "coordinador_idc" && ` · Expedientes activos a su cargo: ${user.responsible_count}`}
                      </p>
                      {user.role === "coordinador_idc" && (
                        <div className="mt-2 text-sm">
                          <span className="font-semibold">Zoho Projects: </span>
                          <StatusBadge tone={user.zoho_sync_status === "sincronizado" ? "positive" : user.zoho_sync_status === "error" ? "negative" : user.zoho_sync_status === "pendiente" ? "warning" : "neutral"}>
                            {ZOHO_SYNC_LABEL[user.zoho_sync_status]}
                          </StatusBadge>
                          {user.zoho_sync_last_error && <p className="mt-1 text-xs text-red-800">{user.zoho_sync_last_error}</p>}
                          {!zohoSyncEnabled && <p className="mt-1 text-xs text-slate-600">Disponible al activar la sincronización en Integraciones.</p>}
                        </div>
                      )}
                      {user.role === "cliente" && (
                        <div className="mt-2 text-sm">
                          <span className="font-semibold">Zoho CRM: </span>
                          <StatusBadge tone={user.crm_sync_status === "sincronizado" ? "positive" : user.crm_sync_status === "error" ? "negative" : user.crm_sync_status === "pendiente" ? "warning" : "neutral"}>
                            {ZOHO_SYNC_LABEL[user.crm_sync_status]}
                          </StatusBadge>
                          {user.crm_synced_at && <p className="mt-1 text-xs text-slate-600">Última sincronización: {formatoFechaHora(user.crm_synced_at)}</p>}
                          {user.crm_sync_last_error && <p className="mt-1 text-xs text-red-800">{user.crm_sync_last_error}</p>}
                          {!crmSyncEnabled && <p className="mt-1 text-xs text-slate-600">Disponible al activar la sincronización de clientes en Integraciones.</p>}
                        </div>
                      )}
                    </div>
                    <StatusBadge tone={user.status === "activo" ? "positive" : user.status === "bloqueado" ? "negative" : user.status === "baja" ? "neutral" : "warning"}>{LABEL[user.status]}</StatusBadge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <SmallButton onClick={() => beginEdit(user)}>Editar datos</SmallButton>
                    <SmallButton onClick={() => void openAccess(user)}>Accesos</SmallButton>
                    {user.role === "coordinador_idc" && (
                      <SmallButton
                        onClick={() => void change(user.id, "sync_zoho")}
                        disabled={!zohoSyncEnabled || user.status !== "activo"}
                      >
                        Sincronizar ahora
                      </SmallButton>
                    )}
                    {user.role === "cliente" && (
                      <SmallButton onClick={() => void change(user.id, "sync_crm")} disabled={!crmSyncEnabled || user.status !== "activo"}>
                        Sincronizar ahora
                      </SmallButton>
                    )}
                    {user.status === "baja"
                      ? <SmallButton onClick={() => void change(user.id, "reactivate")}>Reactivar</SmallButton>
                      : !user.is_self && <SmallButton onClick={() => {
                        setDeactivationTarget(user);
                        setDeactivationReason("");
                        setReassignToId("");
                      }}>Dar de baja</SmallButton>}
                    {!user.is_self && user.role !== "admin_seguridad" && user.status !== "baja" && (
                      <>
                        {user.status === "bloqueado"
                          ? <SmallButton onClick={() => void change(user.id, "unblock")}>Desbloquear</SmallButton>
                          : <SmallButton onClick={() => void change(user.id, "block")}>Bloquear</SmallButton>}
                        <SmallButton onClick={() => void change(user.id, "revoke")}>Revocar sesiones</SmallButton>
                        {user.role === "coordinador_idc" && <SmallButton onClick={() => void change(user.id, "reset_password")}>Restablecer contraseña</SmallButton>}
                        {user.role === "cliente" && <SmallButton onClick={() => void change(user.id, "reset_client_password")}>Generar recuperación</SmallButton>}
                        {Boolean(user.mfa_enabled) && <SmallButton onClick={() => void change(user.id, "disable_mfa")}>Desvincular MFA</SmallButton>}
                      </>
                    )}
                    {user.must_change_password === 1 && <StatusBadge tone="warning">Debe definir contraseña</StatusBadge>}
                    <StatusBadge tone={user.mfa_enabled ? "positive" : "neutral"}>MFA: {user.mfa_enabled ? "Activo" : "No vinculado"}</StatusBadge>
                    {user.mfa_required && !user.mfa_enabled && <StatusBadge tone="negative">MFA pendiente</StatusBadge>}
                  </div>
                </li>
              ))}
            </ul>
          ) : <EmptyState>{search ? "No hay cuentas que coincidan con la búsqueda." : "No hay cuentas que mostrar."}</EmptyState>}
        </Panel>
        </div>
        {accessTarget && (
          <aside role="dialog" aria-modal="true" aria-labelledby="account-access-title" className="fixed inset-y-0 right-0 z-40 w-full max-w-xl overflow-y-auto border-l border-slate-300 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="account-access-title" className="text-lg font-bold">Accesos · {accessTarget.display_name}</h2>
                <p className="text-sm text-slate-600">Sesiones y actividad de autenticación; no se muestran user-agent ni contenido.</p>
              </div>
              <SmallButton onClick={() => setAccessTarget(null)}>Cerrar</SmallButton>
            </div>
            {accessError && <MessageBox tone="error">{accessError}</MessageBox>}
            {accessLoading ? <MessageBox>Cargando accesos…</MessageBox> : accessData && (
              <div className="mt-4 space-y-5">
                <section>
                  <h3 className="font-bold">Sesiones activas ({accessData.sessions.length})</h3>
                  {accessData.sessions.length ? (
                    <ul className="mt-2 space-y-2">
                      {accessData.sessions.map((session) => (
                        <li key={session.id} className="rounded border p-3 text-sm">
                          <p>Inicio: {formatoFechaHora(session.created_at)}</p>
                          <p>Último uso: {formatoFechaHora(session.last_seen_at)}</p>
                          <p>Vence: {formatoFechaHora(session.expires_at)}</p>
                          <SmallButton onClick={() => void closeSession(session.id)}>Cerrar esta sesión</SmallButton>
                        </li>
                      ))}
                    </ul>
                  ) : <EmptyState>No hay sesiones activas.</EmptyState>}
                </section>
                <section>
                  <h3 className="font-bold">Últimos 20 eventos de acceso</h3>
                  {accessData.events.length ? (
                    <ul className="mt-2 space-y-2">
                      {accessData.events.map((event) => (
                        <li key={event.id} className="rounded border p-3 text-sm">
                          <p className="font-semibold">{event.event}</p>
                          <p>{formatoFechaHora(event.createdAt)}{event.ip ? ` · IP ${event.ip}` : ""}</p>
                        </li>
                      ))}
                    </ul>
                  ) : <EmptyState>No hay eventos de acceso registrados.</EmptyState>}
                </section>
                <Link className="font-semibold text-blue-800 underline" href={`/admin/accesos?userId=${encodeURIComponent(accessTarget.id)}`}>
                  Abrir Auditoría filtrada por esta cuenta
                </Link>
              </div>
            )}
          </aside>
        )}
        {editTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="edit-account-title">
            <form onSubmit={saveProfile} className="w-full max-w-lg space-y-3 rounded-lg bg-white p-5 text-[#0d1f33] shadow-xl">
              <h2 id="edit-account-title" className="text-lg font-bold">Editar datos · {editTarget.display_name}</h2>
              <p className="text-sm">El correo de inicio de sesión no se puede editar. La bitácora guarda los campos modificados, nunca sus valores. Se requiere OneAuth reciente.</p>
              <label className="block text-sm font-semibold">Nombre(s)
                <input required maxLength={100} value={editName} onChange={(event) => setEditName(event.target.value)} className="mt-1 w-full rounded border p-2 font-normal" />
              </label>
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={editSurnameEnabled} onChange={(event) => setEditSurnameEnabled(event.target.checked)} />
                Actualizar o borrar apellidos
              </label>
              {editSurnameEnabled && <input aria-label="Nuevos apellidos; vacío para borrar" maxLength={120} value={editSurname} onChange={(event) => setEditSurname(event.target.value)} placeholder="Nuevos apellidos; vacío para borrar" className="w-full rounded border p-2" />}
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={editPhoneEnabled} onChange={(event) => setEditPhoneEnabled(event.target.checked)} />
                Actualizar o borrar teléfono
              </label>
              {editPhoneEnabled && <input aria-label="Nuevo teléfono; vacío para borrar" type="tel" maxLength={40} value={editPhone} onChange={(event) => setEditPhone(event.target.value)} placeholder="Nuevo teléfono; vacío para borrar" className="w-full rounded border p-2" />}
              {editMessage && <MessageBox tone="error">{editMessage}</MessageBox>}
              <div className="flex justify-end gap-2">
                <SmallButton onClick={() => setEditTarget(null)}>Cancelar</SmallButton>
                <SmallButton type="submit">Guardar datos</SmallButton>
              </div>
            </form>
          </div>
        )}
        {deactivationTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="deactivation-title">
            <section className="w-full max-w-lg space-y-3 rounded-lg bg-white p-5 text-[#0d1f33] shadow-xl">
              <h2 id="deactivation-title" className="text-lg font-bold">Dar de baja a {deactivationTarget.display_name}</h2>
              <p className="text-sm">La cuenta no podrá iniciar sesión. El historial y los expedientes se conservan.</p>
              {deactivationTarget.role === "coordinador_idc" && deactivationTarget.responsible_count > 0 && (
                <label className="block text-sm font-semibold">Reasignar {deactivationTarget.responsible_count} expediente(s) activos a
                  <select value={reassignToId} onChange={(event) => setReassignToId(event.target.value)} className="mt-1 w-full rounded border p-2 font-normal" required>
                    <option value="">Selecciona un Gestor IDC activo</option>
                    {localUsers.filter((candidate) => candidate.role === "coordinador_idc" && candidate.status === "activo" && candidate.id !== deactivationTarget.id)
                      .map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.display_name}</option>)}
                  </select>
                </label>
              )}
              {deactivationTarget.role === "coordinador_idc" && deactivationTarget.responsible_count > 0 &&
                !localUsers.some((candidate) => candidate.role === "coordinador_idc" && candidate.status === "activo" && candidate.id !== deactivationTarget.id) &&
                <MessageBox tone="error">No hay otro Gestor IDC activo para recibir los expedientes.</MessageBox>}
              <label className="block text-sm font-semibold">Motivo (mínimo 5 caracteres)
                <textarea value={deactivationReason} onChange={(event) => setDeactivationReason(event.target.value)} maxLength={200} className="mt-1 w-full rounded border p-2 font-normal" rows={3} />
              </label>
              <div className="flex justify-end gap-2">
                <SmallButton onClick={() => setDeactivationTarget(null)}>Cancelar</SmallButton>
                <SmallButton
                  disabled={deactivationReason.trim().length < 5 || (deactivationTarget.role === "coordinador_idc" && deactivationTarget.responsible_count > 0 && !reassignToId)}
                  onClick={() => void change(deactivationTarget.id, "deactivate", deactivationReason, reassignToId)}
                >Confirmar baja</SmallButton>
              </div>
            </section>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeading
        title="Cuentas de ejemplo"
        description="Demostración: estos datos no se guardan y no provienen de la base local."
        badge={<StatusBadge tone="info">Ejemplo</StatusBadge>}
      />
      {GRUPOS.map((group) => (
        <Panel key={group.rol} title={group.titulo}>
          <ul className="space-y-2">
            {usuarios.filter((user) => user.rol === group.rol).map((user) => (
              <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 rounded bg-white p-3 text-sm">
                <span><strong>{user.nombre}</strong><span className="ml-2 text-xs text-slate-600">{ROLE_LABEL[user.rol]}</span></span>
                <span className="flex items-center gap-2 text-xs font-bold"><Dot tipo={DOT[user.estado]} />{LABEL[user.estado]}</span>
              </li>
            ))}
          </ul>
        </Panel>
      ))}
      <Panel title="Sincronizar Gestores IDC con Zoho Projects">
        <MessageBox tone="info">Disponible en la versión local.</MessageBox>
      </Panel>
      <Panel title="Sincronizar clientes con Zoho CRM">
        <MessageBox tone="info">Disponible en la versión local.</MessageBox>
      </Panel>
      <MessageBox>Las acciones sobre estos datos de ejemplo no se guardan.</MessageBox>
    </div>
  );
}
