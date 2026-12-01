"use client";

import { useCallback, useEffect, useState } from "react";
import { ROLE_LABEL, type Role } from "@/data/mock";
import { EmptyState, MessageBox, MetricCard, PageHeading, Panel, SmallButton, StatusBadge } from "@/components/ui";
import ContactRevealGroup from "@/components/ContactRevealGroup";
import { useT } from "@/components/useT";
import { fmt, formatoFechaHoraIdioma } from "@/lib/i18n";

type RecoveryStatus = "pendiente" | "atendida";
type RecoveryRequest = {
  id: string;
  email: string;
  status: RecoveryStatus;
  requestedAt: string;
  handledAt: string | null;
  accountExists: boolean;
  role: Role | null;
  accountStatus: "pendiente" | "activo" | "bloqueado" | "baja" | null;
  discarded: boolean;
  isSelf: boolean;
  contact: {
    userId: string;
    name: string | null;
    apellidos: string | null;
    telefono: string | null;
  } | null;
};
type RecoveryResponse = {
  requests: RecoveryRequest[];
  summary: { pending: number; handled7d: number; averageMinutes: number | null };
  error?: string;
};
type GeneratedCode = { value: string; expiresAt: string };

function accountStatusLabel(status: RecoveryRequest["accountStatus"], tx: (text: string) => string) {
  if (status === "activo") return tx("Activa");
  if (status === "bloqueado") return tx("Bloqueada");
  if (status === "pendiente") return tx("Pendiente");
  if (status === "baja") return tx("De baja");
  return "—";
}

function averageLabel(minutes: number | null, tx: (text: string) => string) {
  if (minutes === null) return tx("Aún no hay datos");
  if (minutes < 1) return tx("Menos de 1 min");
  return fmt(tx("{n} min"), { n: Number(minutes.toFixed(1)) });
}

export default function RecoveryPanel({ mode, showHeading = true }: { mode: "demo" | "local"; showHeading?: boolean }) {
  const { t, idioma } = useT();
  const a = t.admin;
  const tx = useCallback((text: string) => a[text] ?? text, [a]);
  const [tab, setTab] = useState<RecoveryStatus>("pendiente");
  const [requests, setRequests] = useState<RecoveryRequest[]>([]);
  const [summary, setSummary] = useState<RecoveryResponse["summary"] | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(mode === "local");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "warning"; text: string } | null>(null);
  const [setupUrl, setSetupUrl] = useState("");
  const [recoveryCode, setRecoveryCode] = useState<GeneratedCode | null>(null);

  const load = useCallback(async (status: RecoveryStatus) => {
    if (mode !== "local") return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/auth/recovery?status=${status}`);
      const data = await response.json() as RecoveryResponse;
      if (!response.ok) throw new Error(tx(data.error ?? "No se pudieron cargar las solicitudes."));
      setRequests(data.requests);
      setSummary(data.summary);
    } catch (cause) {
      setError(cause instanceof Error ? tx(cause.message) : tx("No se pudieron cargar las solicitudes."));
    } finally {
      setLoading(false);
    }
  }, [mode, tx]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(tab); }, 0);
    return () => window.clearTimeout(timer);
  }, [load, tab]);

  async function act(request: RecoveryRequest, action: "generate" | "generate_code" | "unblock" | "revoke" | "dismiss") {
    setBusy(`${request.id}:${action}`);
    setError("");
    setNotice(null);
    setSetupUrl("");
    setRecoveryCode(null);
    try {
      const response = await fetch("/api/auth/recovery", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action,
          requestId: request.id,
          ...(action === "dismiss" ? { reason: reasons[request.id] ?? "" } : {}),
        }),
      });
      const data = await response.json() as { error?: string; setupUrl?: string; code?: string; expiresAt?: string };
      if (!response.ok) throw new Error(tx(data.error ?? "No fue posible atender la solicitud."));
      if (data.setupUrl) {
        setSetupUrl(data.setupUrl);
        setNotice({ tone: "warning", text: tx("Enlace de un solo uso, válido durante 24 horas. Entrégalo únicamente a la persona titular.") });
      } else if (data.code && data.expiresAt) {
        setRecoveryCode({ value: data.code, expiresAt: data.expiresAt });
        setNotice({ tone: "warning", text: tx("Entrega este código una sola vez por un medio verificado. Vence en 30 minutos.") });
      } else {
        setNotice({ tone: "success", text: tx(action === "dismiss" ? "Solicitud descartada con motivo." : "Solicitud atendida.") });
      }
      await load(tab);
    } catch (cause) {
      setError(cause instanceof Error ? tx(cause.message) : tx("No fue posible atender la solicitud."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      {showHeading && <PageHeading title={tx("Recuperación de acceso")} description={tx("Atención de solicitudes con acciones auditadas; no se muestran contraseñas.")} />}
      {mode === "demo" ? (
      <MessageBox tone="warning">{tx("La recuperación real está disponible en modo local. No se muestran solicitudes de ejemplo.")}</MessageBox>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <MetricCard label={tx("Solicitudes pendientes")} value={summary?.pending ?? "—"} />
            <MetricCard label={tx("Atendidas en 7 días")} value={summary?.handled7d ?? "—"} />
            <MetricCard label={tx("Tiempo promedio de atención")} value={summary ? averageLabel(summary.averageMinutes, tx) : "—"} />
          </div>
          {error && <MessageBox tone="error">{error}</MessageBox>}
          {notice && <MessageBox tone={notice.tone}>
            {notice.text}
            {setupUrl && <a className="mt-2 block break-all font-semibold underline" href={setupUrl}>{setupUrl}</a>}
            {recoveryCode && <p className="mt-2 text-lg font-bold tracking-widest" aria-label={tx("Código de recuperación")}>{recoveryCode.value}</p>}
            {recoveryCode && <p className="text-xs">{tx("Vence: ")}{formatoFechaHoraIdioma(recoveryCode.expiresAt, idioma)}</p>}
          </MessageBox>}
          <Panel title={tx("Solicitudes de recuperación")}>
            <div className="mb-3 flex flex-wrap gap-2" role="tablist" aria-label={tx("Solicitudes por estado")}>
              <SmallButton active={tab === "pendiente"} onClick={() => { setRecoveryCode(null); setTab("pendiente"); }}>{tx("Pendientes")}</SmallButton>
              <SmallButton active={tab === "atendida"} onClick={() => { setRecoveryCode(null); setTab("atendida"); }}>{tx("Atendidas")}</SmallButton>
            </div>
            {loading ? <MessageBox>{tx("Cargando solicitudes…")}</MessageBox> : requests.length === 0 ? (
              <EmptyState>{tx(tab === "pendiente" ? "No hay solicitudes pendientes." : "No hay solicitudes atendidas.")}</EmptyState>
            ) : (
              <ul className="space-y-3">
                {requests.map((request) => (
                  <li key={request.id} className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-bold">{request.email}</p>
                        <p className="text-xs text-slate-600">{tx("Solicitada: ")}{formatoFechaHoraIdioma(request.requestedAt, idioma)}</p>
                        {request.accountExists ? (
                          <p className="mt-1 text-xs text-slate-700">
                            {tx("Cuenta existente")} · {request.role ? tx(ROLE_LABEL[request.role]) : tx("Rol no disponible")} · {accountStatusLabel(request.accountStatus, tx)}
                          </p>
                        ) : <p className="mt-1 text-xs text-slate-600">{tx("No se encontró una cuenta asociada.")}</p>}
                        {request.contact && (
                          <>
                            {request.contact.name && <p className="mt-1 text-xs">{tx("Nombre: ")}{request.contact.name}</p>}
                            <ContactRevealGroup userId={request.contact.userId} values={[
                              { field: "apellidos", label: tx("Apellidos"), masked: request.contact.apellidos ?? tx("No capturados") },
                              { field: "email", label: tx("Correo"), masked: request.email },
                              { field: "telefono_contacto", label: tx("Teléfono"), masked: request.contact.telefono ?? tx("No capturado") },
                            ]} />
                          </>
                        )}
                      </div>
                      <StatusBadge tone={request.discarded ? "neutral" : request.status === "pendiente" ? "warning" : "positive"}>
                        {tx(request.discarded ? "Descartada" : request.status === "pendiente" ? "Pendiente" : "Atendida")}
                      </StatusBadge>
                    </div>
                    {request.accountStatus === "bloqueado" && (
                      <MessageBox tone="error">{tx("Desbloquea la cuenta antes de entregar el código o el enlace.")}</MessageBox>
                    )}
                    {tab === "pendiente" && (
                      <div className="mt-3 flex flex-wrap items-end gap-2">
                        {request.accountExists && !request.isSelf && (
                          <>
                            {(request.role === "cliente" || request.role === "coordinador_idc") && (
                              <>
                                <SmallButton disabled={busy !== null || request.accountStatus === "bloqueado"} onClick={() => void act(request, "generate")}>
                                  {busy === `${request.id}:generate` ? tx("Generando…") : tx("Generar enlace de un solo uso")}
                                </SmallButton>
                                <SmallButton disabled={busy !== null || request.accountStatus === "bloqueado"} onClick={() => void act(request, "generate_code")}>
                                  {busy === `${request.id}:generate_code` ? tx("Generando…") : tx("Generar código")}
                                </SmallButton>
                              </>
                            )}
                            {request.accountStatus === "bloqueado" && (
                              <SmallButton disabled={busy !== null} onClick={() => void act(request, "unblock")}>{tx("Desbloquear")}</SmallButton>
                            )}
                            <SmallButton disabled={busy !== null} onClick={() => void act(request, "revoke")}>{tx("Revocar sesiones")}</SmallButton>
                          </>
                        )}
                        {!request.isSelf && <>
                          <label className="min-w-[220px] flex-1 text-xs font-semibold">
                            {tx("Motivo para descartar")}
                            <input
                              value={reasons[request.id] ?? ""}
                              onChange={(event) => setReasons((current) => ({ ...current, [request.id]: event.target.value }))}
                              maxLength={200}
                              className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-sm font-normal"
                            />
                          </label>
                          <SmallButton
                            disabled={busy !== null || (reasons[request.id] ?? "").trim().length < 5}
                            onClick={() => void act(request, "dismiss")}
                          >
                            {tx("Descartar")}
                          </SmallButton>
                        </>}
                        {request.isSelf && <p className="text-sm text-amber-900">{tx("Esta solicitud debe atenderla otra persona administradora.")}</p>}
                      </div>
                    )}
                    {tab === "atendida" && request.handledAt && (
                      <p className="mt-2 text-xs text-slate-600">{tx("Atendida: ")}{formatoFechaHoraIdioma(request.handledAt, idioma)}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <MessageBox>{tx("Todas las acciones quedan en la bitácora. Nadie conoce ni fija la contraseña de otra persona.")}</MessageBox>
        </>
      )}
    </div>
  );
}
