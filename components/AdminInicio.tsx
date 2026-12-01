import Link from "next/link";
import { AdminDashboardData } from "@/lib/admin/dashboard";
import { EmptyState, KpiCard, MessageBox, MetricCard, PageHeading, Panel, SmallButton, StatusBadge } from "@/components/ui";
import GraficaBarras from "@/components/GraficaBarras";
import { getT } from "@/lib/i18n/servidor";
import { fmt } from "@/lib/i18n";

const QUICK_LINKS = [
  { href: "/admin/usuarios", label: "Cuentas" },
  { href: "/admin/recuperacion", label: "Recuperación de acceso" },
  { href: "/admin/accesos", label: "Auditoría" },
  { href: "/admin/integraciones", label: "Integraciones" },
  { href: "/admin/almacenamiento", label: "Almacenamiento" },
  { href: "/seguridad", label: "Seguridad" },
];

export default async function AdminInicio({ data }: { data: AdminDashboardData }) {
  const { t } = await getT();
  const a = t.admin;
  const tx = (text: string) => a[text] ?? text;
  const activityItems = [
    { key: "login-ok", label: tx("Inicios de sesión correctos"), value: data.activity.loginsOk },
    { key: "login-failed", label: tx("Inicios de sesión fallidos"), value: data.activity.loginsFailed },
    { key: "blocks", label: tx("Bloqueos"), value: data.activity.blocks },
    { key: "mfa-failed", label: tx("MFA fallidos"), value: data.activity.mfaFailed },
    { key: "mfa-decrypt", label: tx("Descifrados MFA fallidos"), value: data.activity.mfaDecryptFailed },
    { key: "password-links", label: tx("Enlaces de contraseña emitidos"), value: data.activity.passwordLinks },
  ];
  const activityTotal = activityItems.reduce((sum, item) => sum + item.value, 0);
  const active = data.statuses.find((item) => item.status === "activo")?.count ?? 0;
  const blocked = data.statuses.find((item) => item.status === "bloqueado")?.count ?? 0;
  const totalAccounts = data.roleStatuses.reduce((sum, item) => sum + Object.values(item.counts).reduce((a, b) => a + b, 0), 0);
  const coverage = data.mfa.requiredTotal ? `${Math.round(data.mfa.requiredEnabled / data.mfa.requiredTotal * 100)}%` : tx("Sin cuentas");
  const roleSeries = [
    { key: "activo", label: tx("Activas"), color: "#10b981", sigla: "A" },
    { key: "bloqueado", label: tx("Bloqueadas"), color: "#ef4444", sigla: "B" },
    { key: "pendiente", label: tx("Pendientes"), color: "#f59e0b", sigla: "P" },
    { key: "baja", label: tx("Bajas"), color: "#64748b", sigla: "D" },
  ];
  const loginSeries = [
    { key: "correctos", label: tx("Correctos"), color: "#10b981" },
    { key: "fallidos", label: tx("Fallidos"), color: "#ef4444" },
  ];
  const zohoSeries = [
    { key: "enviados", label: tx("Enviados"), color: "#2563eb" },
    { key: "fallidos", label: tx("Fallidos"), color: "#ef4444" },
  ];
  const dailyBars = (kind: "login" | "zoho") => data.daily.map((day) => {
    const [year, month, date] = day.fecha.split("-");
    const values = kind === "login" ? [day.correctos, day.fallidos] : [day.enviados, day.enviosFallidos];
    return {
      id: `${kind}-${day.fecha}`,
      label: `${date}/${month}`,
      descripcion: fmt(kind === "login" ? a["{fecha}: {n} correctos, {m} fallidos"] : a["{fecha}: {n} enviados, {m} fallidos"], {
        fecha: `${date}/${month}/${year}`,
        n: values[0],
        m: values[1],
      }),
      valores: values,
    };
  });

  return (
    <div className="space-y-4">
      <PageHeading
        title={tx("Administración de seguridad")}
        description={tx("Resumen de cuentas, MFA, actividad e integraciones. Solo se muestran metadatos.")}
        badge={data.example && <StatusBadge tone="info">{tx("Ejemplo")}</StatusBadge>}
      />
      {data.pendingRecoveries > 0 && (
        <MessageBox tone="warning">
          <Link className="font-semibold underline" href="/admin/recuperacion">
            {data.pendingRecoveries} {tx(data.pendingRecoveries === 1 ? "solicitud de recuperación pendiente" : "solicitudes de recuperación pendientes")}
          </Link>
        </MessageBox>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard titulo={tx("Cuentas activas")} valor={active} color="#2563eb" leyenda={fmt(a["Total: {total} · Bloqueadas: {bloqueadas}"], { total: totalAccounts, bloqueadas: blocked })} />
        <KpiCard titulo={tx("Cobertura MFA de roles obligatorios")} valor={coverage} color="#7c4dff" leyenda={fmt(a["{activas} de {total} cuentas"], { activas: data.mfa.requiredEnabled, total: data.mfa.requiredTotal })} />
        <KpiCard titulo={tx("Alertas de seguridad en 24 h")} valor={data.alerts.alerts24h} color={data.alerts.alerts24h > 0 ? "#dc2626" : "#10b981"} />
        <KpiCard titulo={tx("Envíos a Zoho fallidos")} valor={data.integrations.failed} color="#f59e0b" />
        <KpiCard titulo={tx("Mensajes (14 días)")} valor={data.mensajes.total14Dias} color="#2563eb" leyenda={fmt(a["{n} sin responder más de 24 h"], { n: data.mensajes.sinResponderMas24h })} />
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <div className="min-w-0 xl:col-span-2">
          <Panel title={tx("Inicios de sesión por día (últimos 14 días)")}>
            <GraficaBarras anchoBarra={68} series={loginSeries} grupos={[{ id: "logins", label: tx("Días en Hermosillo"), barras: dailyBars("login") }]} />
          </Panel>
        </div>
        <div className="min-w-0 xl:col-span-2">
          <Panel title={tx("Envíos a Zoho por día (últimos 14 días)")}>
            <GraficaBarras anchoBarra={68} series={zohoSeries} grupos={[{ id: "zoho", label: tx("Días en Hermosillo"), barras: dailyBars("zoho") }]} />
          </Panel>
        </div>
        <Panel title={tx("Cuentas por rol y estado")}>
          <GraficaBarras horizontal series={roleSeries} grupos={[{ id: "roles", label: tx("Roles"), barras: data.roleStatuses.map((row) => ({
            id: `role-${row.label}`, label: tx(row.label),
            descripcion: fmt(a["{rol}: {activas} activas, {bloqueadas} bloqueadas, {pendientes} pendientes, {bajas} bajas"], {
              rol: tx(row.label), activas: row.counts.activo, bloqueadas: row.counts.bloqueado, pendientes: row.counts.pendiente, bajas: row.counts.baja,
            }),
            valores: [row.counts.activo, row.counts.bloqueado, row.counts.pendiente, row.counts.baja],
          })) }]} />
        </Panel>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        <Panel title={tx("Cuentas")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-3 sm:col-span-2">
              <h3 className="font-bold">{tx("Totales por rol")}</h3>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {data.roles.map((item) => (
                  <li key={item.role} className="flex items-center justify-between gap-2 rounded bg-slate-50 px-3 py-2 text-sm">
                    <span>{tx(item.label)}</span><strong>{item.count}</strong>
                  </li>
                ))}
              </ul>
            </section>
            <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
              <h3 className="font-bold">{tx("Totales por estado")}</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {data.statuses.map((item) => (
                  <li key={item.status} className="flex justify-between gap-2"><span>{tx(item.label)}</span><strong>{item.count}</strong></li>
                ))}
              </ul>
            </section>
            <div className="grid gap-3">
              <MetricCard label={tx("Pendientes de contraseña")} value={data.pendingPasswords} />
              <MetricCard label={tx("Solicitudes de registro pendientes")} value={data.pendingRegistrations} />
            </div>
          </div>
        </Panel>

        <Panel title={tx("Autenticación MFA")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <MetricCard label={tx("Cuentas con MFA activo")} value={data.mfa.enabled} />
            <section className="rounded-lg border border-slate-200 bg-white p-3">
              <h3 className="text-sm font-bold">{tx("Roles que lo requieren")}</h3>
              <ul className="mt-2 space-y-1 text-sm">
                {data.mfa.requiredRoles.map((item) => <li key={item.role}>{tx(item.label)}</li>)}
              </ul>
            </section>
          </div>
          <section className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
            <h3 className="text-sm font-bold">{tx("Cuentas obligatorias sin vincular")}</h3>
            {data.mfa.missingRequired.length ? (
              <ul className="mt-2 space-y-1 text-sm">
                {data.mfa.missingRequired.map((item) => <li key={item.role}>{tx(item.role)}: {item.count}</li>)}
              </ul>
            ) : <p className="mt-2 text-sm text-slate-600">{tx("Todas las cuentas de los roles obligatorios tienen MFA activo.")}</p>}
          </section>
        </Panel>

        <Panel title={tx("Actividad de las últimas 24 horas")}>
          {activityTotal === 0 ? <EmptyState>{tx("Aún no hay actividad.")}</EmptyState> : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {activityItems.map((item) => (
                <li key={item.key} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                  <span>{item.label}</span><strong>{item.value}</strong>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={tx("Integraciones")}>
          <div className="grid gap-3 sm:grid-cols-3">
            <MetricCard label={tx("Pendientes")} value={data.integrations.pending} />
            <MetricCard label={tx("Enviados")} value={data.integrations.sent} />
            <MetricCard label={tx("Fallidos")} value={data.integrations.failed} />
          </div>
          <p className="mt-3 text-sm">{tx("Transporte actual:")} <strong>{data.integrations.transport.toUpperCase()}</strong></p>
          <Link className="mt-3 inline-flex rounded-md bg-[#5885b1] px-3 py-2 text-xs font-semibold text-white hover:bg-[#3d6a99]" href="/admin/integraciones">{tx("Ver Integraciones")}</Link>
        </Panel>

        <Panel title={tx("Aviso de privacidad")}>
          <p className="text-sm font-semibold">{fmt(a["Aviso de privacidad vigente: versión {version} (borrador)"], { version: data.privacyNotice.version })}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <MetricCard label={tx("Expedientes con versión vigente")} value={data.privacyNotice.currentAccepted} />
            <MetricCard label={tx("Expedientes con versión anterior")} value={data.privacyNotice.previousAccepted} />
          </div>
        </Panel>

        <Panel title={tx("Alertas")}>
          {data.alerts.blockedResponsibles === 0 && data.alerts.failedOutbox === 0 && !data.alerts.backupStale && data.alerts.integrityErrors === 0 ? (
            <EmptyState>{tx("Sin alertas activas.")}</EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <MetricCard label={tx("Envíos fallidos")} value={data.alerts.failedOutbox} />
              {data.alerts.backupStale && (
                <section className="rounded-lg border border-amber-300 bg-amber-50 p-3">
                  <h3 className="text-sm font-bold">{tx("Respaldo pendiente")}</h3>
                  <p className="mt-1 text-sm">{tx("No hay un respaldo verificado de las últimas 24 horas.")}</p>
                  <Link className="mt-2 inline-flex font-semibold underline" href="/admin/almacenamiento">{tx("Respaldar ahora")}</Link>
                </section>
              )}
              {data.alerts.integrityErrors > 0 && (
                <section className="rounded-lg border border-red-300 bg-red-50 p-3">
                  <h3 className="text-sm font-bold">{tx("Integridad de archivos")}</h3>
                  <p className="mt-1 text-sm">{fmt(a["{n} problema(s) en la última revisión."], { n: data.alerts.integrityErrors })}</p>
                  <Link className="mt-2 inline-flex font-semibold underline" href="/admin/almacenamiento">{tx("Revisar almacenamiento")}</Link>
                </section>
              )}
              <section className="rounded-lg border border-slate-200 bg-white p-3">
                <h3 className="text-sm font-bold">{tx("Expedientes con responsable bloqueado")}</h3>
                <p className="mt-1 text-2xl font-extrabold">{data.alerts.blockedResponsibles}</p>
                {data.alerts.blockedResponsibles === 0 && <p className="mt-2 text-sm text-slate-600">{tx("Ninguno.")}</p>}
              </section>
            </div>
          )}
        </Panel>

        <Panel title={tx("Accesos rápidos")}>
          <nav aria-label={tx("Accesos rápidos de administración")} className="flex flex-wrap gap-2">
            {QUICK_LINKS.map((item) => (
              <Link key={item.href} href={item.href}><SmallButton>{tx(item.label)}</SmallButton></Link>
            ))}
          </nav>
        </Panel>
      </div>
    </div>
  );
}
