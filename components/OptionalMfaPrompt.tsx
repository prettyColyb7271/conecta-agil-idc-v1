"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MessageBox } from "@/components/ui";
import { useT } from "@/components/useT";

export default function OptionalMfaPrompt() {
  const { t } = useT();
  const c = t.cliente;
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/auth/mfa", { signal: controller.signal }).then(async (response) => {
      const data = await response.json() as { enabled?: boolean; error?: string };
      if (!response.ok) throw new Error(data.error ?? c.mfaError);
      setVisible(!data.enabled);
    }).catch((cause: unknown) => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : c.mfaError);
    });
    return () => controller.abort();
  }, [c.mfaError]);

  if (error) return <MessageBox tone="error">{error}</MessageBox>;
  if (!visible) return null;
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded border border-blue-400 bg-blue-50 p-3 text-sm text-[#0d1f33]">
      <p>{c.mfaTexto}</p>
      <span className="flex gap-3">
        <Link href="/seguridad" className="font-semibold underline">{c.mfaConfigurar}</Link>
        <button type="button" className="font-semibold underline" onClick={() => setVisible(false)}>{c.mfaOmitir}</button>
      </span>
    </section>
  );
}
