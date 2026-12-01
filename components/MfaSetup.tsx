"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { MessageBox, Panel, SmallButton, StatusBadge } from "@/components/ui";
import { useT } from "@/components/useT";

type MfaState = { enabled: boolean; setup?: { secret: string; otpauthUri: string }; backupCodes?: string[] };

export default function MfaSetup({ required = false }: { required?: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<MfaState>({ enabled: false });
  const [code, setCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const { t } = useT();
  const a = t.admin;
  const tx = useCallback((text: string) => a[text] ?? text, [a]);

  const load = useCallback(async () => {
    const response = await fetch("/api/auth/mfa");
    const data = await response.json() as { enabled?: boolean; error?: string };
    if (!response.ok) setMessage({ tone: "error", text: tx(data.error ?? "No se pudo consultar MFA.") });
    else setState({ enabled: Boolean(data.enabled) });
  }, [tx]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function start() {
    const response = await fetch("/api/auth/mfa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "begin" }) });
    const data = await response.json() as { secret?: string; otpauthUri?: string; error?: string };
    if (!response.ok || !data.secret || !data.otpauthUri) setMessage({ tone: "error", text: tx(data.error ?? "No se pudo iniciar MFA.") });
    else {
      setState({ enabled: false, setup: { secret: data.secret, otpauthUri: data.otpauthUri } });
      setMessage(null);
    }
  }
  async function confirm() {
    const response = await fetch("/api/auth/mfa", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "confirm", code }) });
    const data = await response.json() as MfaState & { error?: string };
    if (!response.ok) setMessage({ tone: "error", text: tx(data.error ?? "Código inválido.") });
    else {
      setState({ enabled: true, backupCodes: data.backupCodes });
      setCode("");
      setMessage({ tone: "success", text: tx("MFA activado.") });
      router.refresh();
    }
  }
  async function disable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response = await fetch("/api/auth/mfa", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "disable", password, code: disableCode }),
    });
    const data = await response.json() as { enabled?: boolean; error?: string };
    if (!response.ok) setMessage({ tone: "error", text: tx(data.error ?? "No se pudo desvincular MFA.") });
    else {
      setState({ enabled: false });
      setPassword("");
      setDisableCode("");
      setMessage({ tone: "success", text: tx("MFA desvinculado.") });
      router.refresh();
    }
  }

  return <div className="space-y-4">
    <Panel title={tx("Vincular OneAuth")}>
      <div className="space-y-3 rounded bg-white p-3">
        <p>{tx("La autenticación de dos factores protege el acceso a tu cuenta.")}</p>
        {state.enabled ? <>
          <StatusBadge tone="positive">{tx("MFA activo")}</StatusBadge>
          {!required && (
            <form onSubmit={(event) => void disable(event)} className="grid max-w-md gap-2 rounded border p-3">
              <p className="text-sm">{tx("Para desvincularlo, confirma tu contraseña y un código actual de OneAuth.")}</p>
              <label className="text-sm font-semibold">{tx("Contraseña actual")}
                <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="mt-1 w-full rounded border p-2 font-normal" />
              </label>
              <label className="text-sm font-semibold">{tx("Código OneAuth")}
                <input required inputMode="numeric" autoComplete="one-time-code" value={disableCode} onChange={(event) => setDisableCode(event.target.value)} className="mt-1 w-full rounded border p-2 font-normal" />
              </label>
              <SmallButton type="submit">{tx("Desvincular MFA")}</SmallButton>
            </form>
          )}
          {required && <p className="text-sm">{tx("Tu rol requiere MFA; no se puede desvincular.")}</p>}
        </> : <>
          {!state.setup && <SmallButton onClick={() => void start()}>{tx("Iniciar vinculación")}</SmallButton>}
          {state.setup && <section className="space-y-2 rounded border p-4">
            <p>{tx("Escanea este código con OneAuth u otra aplicación Authenticator:")}</p>
            <QRCodeSVG value={state.setup.otpauthUri} size={224} marginSize={4} title={tx("Código QR de vinculación MFA")} />
            <p>{tx("Si no puedes escanearlo, agrega la cuenta manualmente, selecciona código basado en tiempo e introduce este secreto:")}</p>
            <code className="block font-bold">{state.setup.secret}</code>
            <details>
              <summary>{tx("Mostrar URI para aplicaciones compatibles")}</summary>
              <code className="block break-all text-sm">{state.setup.otpauthUri}</code>
            </details>
            <label className="block text-sm font-semibold">{tx("Código de 6 dígitos")}
              <input className="mt-1 block max-w-xs rounded border p-2 font-normal" value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" />
            </label>
            <SmallButton onClick={() => void confirm()}>{tx("Confirmar MFA")}</SmallButton>
          </section>}
        </>}
        {message && <MessageBox tone={message.tone}>{message.text}</MessageBox>}
      </div>
    </Panel>
    <Panel title={tx("Códigos de respaldo")}>
      {state.backupCodes ? (
        <div className="rounded bg-white p-3">
          <p>{tx("Guárdalos ahora; no volverán a mostrarse.")}</p>
          <pre className="mt-2 overflow-auto rounded bg-slate-50 p-3 text-sm">{state.backupCodes.join("\n")}</pre>
        </div>
      ) : <MessageBox>{tx("Los códigos se muestran una sola vez al terminar la vinculación.")}</MessageBox>}
    </Panel>
    <MessageBox tone="warning">{tx("No proyectes esta pantalla: el QR y los códigos dan acceso a la cuenta.")}</MessageBox>
  </div>;
}
