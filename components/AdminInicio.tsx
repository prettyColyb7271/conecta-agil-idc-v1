import Link from "next/link";
import { AdminDashboardData } from "@/lib/admin/dashboard";
import { EmptyState, KpiCard, MessageBox, MetricCard, PageHeading, Panel, SmallButton, StatusBadge } from "@/components/ui";
import GraficaBarras from "@/components/GraficaBarras";

const QUICK_LINKS = [
  { href: "/admin/usuarios", label: "Cuentas" },
  { href: "/admin/recuperacion", label: "Recuperación de acceso" },
  { href: "/admin/accesos", label: "Auditoría" },
  { href: "/admin/integraciones", label: "Integraciones" },
  { href: "/admin/almacenamiento", label: "Almacenamiento" },
  { href: "/seguridad", label: "Seguridad" },
];

export default function AdminInicio({ data }: { data: AdminDashboardData }) {
  const activityItems = [
    { key: "login-ok", label: "Inicios de sesión correctos", value: data.activity.loginsOk },
    { key: "login-failed", label: "Inicios de sesión fallidos", value: data.activity.loginsFailed },
    { key: "blocks", label: "Bloqueos", value: data.activity.blocks },
    { key: "mfa-failed", label: "MFA fallidos", value: data.activity.mfaFailed },
    { key: "mfa-decrypt", label: "Descifrados MFA fallidos", value: data.activity.mfaDecryptFailed },
    { key: "password-links", label: "Enlaces de contraseña emitidos", value: data.activity.passwordLinks },
  ];
  const activityTotal = activityItems.reduce((sum, item) => sum + item.value, 0);
  const active = data.statuses.find((item) => item.status === "activo")?.count ?? 0;
  const blocked = data.statuses.find((item) => item.status === "bloqueado")?.count ?? 0;
  const totalAccounts = data.roleStatuses.reduce((sum, item) => sum + Object.values(item.counts).reduce((a, b) => a + b, 0), 0);
  const coverage = data.mfa.requiredTotal ? `${Math.round(data.mfa.requiredEnabled / data.mfa.requiredTotal * 100)}%` : "Sin cuentas";
  const roleSeries = [
    { key: "activo", label: "Activas", color: "#10b981", sigla: "A" },
    { key: "bloqueado", label: "Bloqueadas", color: "#ef4444", sigla: "B" },
    { key: "pendiente", label: "Pendientes", color: "#f59e0b", sigla: "P" },
    { key: "baja", label: "Bajas", color: "#64748b", sigla: "D" },
  ];
  const loginSeries = [
    { key: "correctos", label: "Correctos", color: "#10b981" },
    { key: "fallidos", label: "Fallidos", color: "#ef4444" },
  ];
  const zohoSeries = [
    { key: "enviados", label: "Enviados", color: "#2563eb" },
    { key: "fallidos", label: "Fallidos", color: "#ef4444" },
  ];
  const dailyBars = (kind: "login" | "zoho") => data.daily.map((day) => {
    const [year, month, date] = day.fecha.split("-");
    const values = kind === "login" ? [day.correctos, day.fallidos] : [day.enviados, day.enviosFallidos];
    return {
      id: `${kind}-${day.fecha}`,
      label: `${date}/${month}`,
      descripcion: `${date}/${month}/${year}: ${values[0]} ${kind === "login" ? "correctos" : "enviados"}, ${values[1]} fallidos`,
      valores: values,
    };
  });

  return (
    <div className="space-y-4">
      <PageHeading
        title="Administración de seguridad"
        description="Resumen de cuentas, MFA, actividad e integraciones. Solo se muestran metadatos."
        badge={data.example && <StatusBadge tone="info">Ejemplo</StatusBadge>}
      />
      {data.pendingRecoveries > 0 && (
        <MessageBox tone="warning">
          <Link className="font-semibold underline" href="/admin/recuperacion">
            {data.pendingRecoveries} {data.pendingRecoveries === 1 ? "solicitud de recuperación pendiente" : "solicitudes de recuperación pendientes"}
          </Link>
        </MessageBox>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard titulo="Cuentas activas" valor={active} color="#2563eb" leyenda={`Total: ${totalAccounts} · Bloqueadas: ${blocked}`} />
        <KpiCard titulo="Cobertura MFA de roles obligatorios" valor={coverage} color="#7c4dff" leyenda={`${data.mfa.requiredEnabled} de ${data.mfa.requiredTotal} cuentas`} />
        <KpiCard titulo="Alertas de seguridad en 24 h" valor={data.alerts.alerts24h} color={data.alerts.alerts24h > 0 ? "#dc2626" : "#10b981"} />
        <KpiCard titulo="Envíos a Zoho fallidos" valor={data.integrations.failed} color="#f59e0b" />
        <KpiCard titulo="Mensajes (14 días)" valor={data.mensajes.total14Dias} color="#2563eb" leyenda={`${data.mensajes.sinResponderMas24h} sin responder más de 24 h`} />
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <div className="min-w-0 xl:col-span-2">
          <Panel title="Inicios de sesión por día (últimos 14 días)">
            <GraficaBarras anchoBarra={68} series={loginSeries} grupos={[{ id: "logins", label: "Días en Hermosillo", barras: dailyBars("login") }]} />
          </Panel>
        </div>
        <div className="min-w-0 xl:col-span-2">
          <Panel title="Envíos a Zoho por día (últimos 14 días)">
            <GraficaBarras anchoBarra={68} series={zohoSeries} grupos={[{ id: "zoho", label: "Días en Hermosillo", barras: dailyBars("zoho") }]} />
          </Panel>
        </div>
        <Panel title="Cuentas por rol y estado">
          <GraficaBarras horizontal series={roleSeries} grupos={[{ id: "roles", label: "Roles", barras: data.roleStatuses.map((row) => ({
            id: `role-${row.label}`, label: row.label,
            descripcion: `${row.label}: ${row.counts.activo} activas, ${row.counts.bloqueado} bloqueadas, ${row.counts.pendiente} pendientes, ${row.counts.baja} bajas`,
            valores: [row.counts.activo, row.counts.bloqueado, row.counts.pendiente, row.counts.baja],
          })) }]} />
        </Panel>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <Panel title="Cuentas">
          <div className="grid gap-3 sm:grid-cols-2">
            <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 sm:col-span-2">
              <h3 className="font-bold">Totales por rol</h3>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {data.roles.map((item) => (
                  <li key={item.role} className="flex items-center justify-between gap-2 rounded bg-slate-50 px-3 py-2 text-sm">
                    <span>{item.label}</span><strong>{item.count}</strong>
                  </li>
                ))}
              </ul>
            </section>
            <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
              <h3 className="font-bold">Totales por estado</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {data.statuses.map((item) => (
                  <li key={item.status} className="flex justify-between gap-2"><span>{item.label}</span><strong>{item.count}</strong></li>
                ))}
              </ul>
            </section>
            <div className="grid gap-3">
              <MetricCard label="Pendientes de contraseña" value={data.pendingPasswords} />
              <MetricCard label="Solicitudes de registro pendientes" value={data.pendingRegistrations} />
            </div>
          </div>
        </Panel>

        <Panel title="Autenticación MFA">
          <div className="grid gap-3 sm:grid-cols-2">
            <MetricCard label="Cuentas con MFA activo" value={data.mfa.enabled} />
            <section className="rounded-lg border border-slate-200 bg-white p-3">
              <h3 className="text-sm font-bold">Roles que lo requieren</h3>
              <ul className="mt-2 space-y-1 text-sm">
                {data.mfa.requiredRoles.map((item) => <li key={item.role}>{item.label}</li>)}
              </ul>
            </section>
          </div>
          <section className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
            <h3 className="text-sm font-bold">Cuentas obligatorias sin vincular</h3>
            {data.mfa.missingRequired.length ? (
              <ul className="mt-2 space-y-1 text-sm">
                {data.mfa.missingRequired.map((item) => <li key={item.role}>{item.role}: {item.count}</li>)}
              </ul>
            ) : <p className="mt-2 text-sm text-slate-600">Todas las cuentas de los roles obligatorios tienen MFA activo.</p>}
          </section>
        </Panel>

        <Panel title="Actividad de las últimas 24 horas">
          {activityTotal === 0 ? <EmptyState>Aún no hay actividad.</EmptyState> : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {activityItems.map((item) => (
                <li key={item.key} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                  <span>{item.label}</span><strong>{item.value}</strong>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Integraciones">
          <div className="grid gap-3 sm:grid-cols-3">
            <MetricCard label="Pendientes" value={data.integrations.pending} />
            <MetricCard label="Enviados" value={data.integrations.sent} />
            <MetricCard label="Fallidos" value={data.integrations.failed} />
          </div>
          <p className="mt-3 text-sm">Transporte actual: <strong>{data.integrations.transport.toUpperCase()}</strong></p>
          <Link className="mt-3 inline-flex rounded-md bg-[#5885b1] px-3 py-2 text-xs font-semibold text-white hover:bg-[#3d6a99]" href="/admin/integraciones">Ver Integraciones</Link>
        </Panel>

        <Panel title="Aviso de privacidad">
          <p className="text-sm font-semibold">Aviso de privacidad vigente: versión {data.privacyNotice.version} (borrador)</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <MetricCard label="Expedientes con versión vigente" value={data.privacyNotice.currentAccepted} />
            <MetricCard label="Expedientes con versión anterior" value={data.privacyNotice.previousAccepted} />
          </div>
        </Panel>

        <Panel title="Alertas">
          {data.alerts.blockedResponsibles === 0 && data.alerts.failedOutbox === 0 && !data.alerts.backupStale && data.alerts.integrityErrors === 0 ? (
            <EmptyState>Sin alertas activas.</EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <MetricCard label="Envíos fallidos" value={data.alerts.failedOutbox} />
              {data.alerts.backupStale && (
                <section className="rounded-lg border border-amber-300 bg-amber-50 p-3">
                  <h3 className="text-sm font-bold">Respaldo pendiente</h3>
                  <p className="mt-1 text-sm">No hay un respaldo verificado de las últimas 24 horas.</p>
                  <Link className="mt-2 inline-flex font-semibold underline" href="/admin/almacenamiento">Respaldar ahora</Link>
                </section>
              )}
              {data.alerts.integrityErrors > 0 && (
                <section className="rounded-lg border border-red-300 bg-red-50 p-3">
                  <h3 className="text-sm font-bold">Integridad de archivos</h3>
                  <p className="mt-1 text-sm">{data.alerts.integrityErrors} problema(s) en la última revisión.</p>
                  <Link className="mt-2 inline-flex font-semibold underline" href="/admin/almacenamiento">Revisar almacenamiento</Link>
                </section>
              )}
              <section className="rounded-lg border border-slate-200 bg-white p-3">
                <h3 className="text-sm font-bold">Expedientes con responsable bloqueado</h3>
                <p className="mt-1 text-2xl font-extrabold">{data.alerts.blockedResponsibles}</p>
                {data.alerts.blockedResponsibles === 0 && <p className="mt-2 text-sm text-slate-600">Ninguno.</p>}
              </section>
            </div>
          )}
        </Panel>

        <Panel title="Accesos rápidos">
          <nav aria-label="Accesos rápidos de administración" className="flex flex-wrap gap-2">
            {QUICK_LINKS.map((item) => (
              <Link key={item.href} href={item.href}><SmallButton>{item.label}</SmallButton></Link>
            ))}
          </nav>
        </Panel>
      </div>
    </div>
  );
}
