"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMensajesNoLeidos } from "@/lib/mensajes-no-leidos-client";

export default function MensajesMenu({ role, disabled, modoDemo }: { role: "cliente" | "coordinador_idc"; disabled: boolean; modoDemo: boolean }) {
  const pathname = usePathname();
  const href = role === "cliente" ? "/portal/mensajes" : "/gestor/mensajes";
  const { total, error } = useMensajesNoLeidos(role, modoDemo, disabled);
  const contenido = <>
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 5h16v11H9l-5 4V5Z" /></svg>
    <span>Mensajes</span>
    {total !== null && total > 0 && <span aria-label={`${total} mensajes sin leer`} className="rounded-full bg-[#10c98a] px-1.5 text-[#0d1f33]">{total}</span>}
    {error && <span title="No fue posible consultar los mensajes no leídos" aria-label="Contador no disponible">!</span>}
  </>;
  if (disabled) return <span aria-disabled="true" title="Primero vincula OneAuth" className="flex items-center gap-2 cursor-not-allowed rounded border border-white/40 px-3 py-1 text-sm text-white/60">{contenido}</span>;
  return <Link href={href} className={`flex items-center gap-2 rounded border border-white/60 px-3 py-1 text-sm ${pathname === href ? "bg-[#10c98a] font-bold text-[#0d1f33]" : "hover:bg-white/10"}`}>{contenido}</Link>;
}
