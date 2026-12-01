"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMensajesNoLeidos } from "@/lib/mensajes-no-leidos-client";
import { useT } from "@/components/useT";
import { fmt } from "@/lib/i18n";

export default function MensajesMenu({ role, disabled, modoDemo }: { role: "cliente" | "coordinador_idc"; disabled: boolean; modoDemo: boolean }) {
  const pathname = usePathname();
  const { t } = useT();
  const href = role === "cliente" ? "/portal/mensajes" : "/gestor/mensajes";
  const { total, error } = useMensajesNoLeidos(role, modoDemo, disabled);
  const contenido = <>
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 5h16v11H9l-5 4V5Z" /></svg>
    <span>{t.comun.mensajes}</span>
    {total !== null && total > 0 && <span aria-label={fmt(t.shell.mensajesSinLeerN, { n: total })} className="rounded-full bg-[#10c98a] px-1.5 text-[#0d1f33]">{total}</span>}
    {error && <span title={t.shell.errorMensajes} aria-label={t.shell.contadorNoDisponible}>!</span>}
  </>;
  if (disabled) return <span aria-disabled="true" title={t.shell.primeroOneAuth} className="flex items-center gap-2 cursor-not-allowed rounded border border-white/40 px-3 py-1 text-sm text-white/60">{contenido}</span>;
  return <Link href={href} className={`flex items-center gap-2 rounded border border-white/60 px-3 py-1 text-sm ${pathname === href ? "bg-[#10c98a] font-bold text-[#0d1f33]" : "hover:bg-white/10"}`}>{contenido}</Link>;
}
