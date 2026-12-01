"use client";

import Link from "next/link";
import { RefObject, useEffect, useState } from "react";
import type { Role } from "@/data/mock";
import { useT } from "@/components/useT";
import { fmt } from "@/lib/i18n";

type Notification = { id: string; title: string; body: string; read_at: string | null };
type NotificationResponse = { notifications?: Notification[]; pendingRecoveryCount?: number };

const DEMO_NOTIFICATIONS: Notification[] = [
  { id: "demo-notification-1", title: "Documento por revisar", body: "IDC-DEMO-0001 · R03 pendiente de validar.", read_at: null },
  { id: "demo-notification-2", title: "Mensaje nuevo", body: "Tienes un mensaje nuevo en tu expediente IDC-DEMO-0001.", read_at: null },
  { id: "demo-notification-3", title: "Aviso del expediente", body: "Consulta los avisos de tu expediente ficticio.", read_at: "2026-11-29T00:00:00.000Z" },
];

export default function NotificationsBell({
  localMode,
  role,
  disabled,
  open,
  buttonRef,
  onToggle,
}: {
  localMode: boolean;
  role: Role;
  disabled: boolean;
  open: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
}) {
  const { t } = useT();
  const [items, setItems] = useState<Notification[]>([]);
  const [pendingRecoveryCount, setPendingRecoveryCount] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!localMode || disabled) return;
    let active = true;
    async function loadNotifications() {
      try {
        const response = await fetch("/api/notifications");
        if (!response.ok) throw new Error("No fue posible consultar las notificaciones.");
        const body = await response.json() as NotificationResponse;
        if (!Array.isArray(body.notifications) || typeof body.pendingRecoveryCount !== "number") {
          throw new Error("La respuesta de notificaciones no es válida.");
        }
        if (!active) return;
        setItems(body.notifications);
        setPendingRecoveryCount(role === "admin_seguridad" ? body.pendingRecoveryCount : 0);
        setError("");
      } catch {
        if (active) setError(t.shell.errorNotificaciones);
      }
    }
    void loadNotifications();
    return () => { active = false; };
  }, [disabled, localMode, role, t]);

  const displayedItems = localMode ? items : DEMO_NOTIFICATIONS;
  const displayedRecoveryCount = localMode
    ? pendingRecoveryCount
    : role === "admin_seguridad" ? 1 : 0;
  const unreadCount = displayedItems.filter((item) => !item.read_at).length + displayedRecoveryCount;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="toolbar-notifications-dropdown"
        aria-label={fmt(t.shell.notifSinLeer, { n: unreadCount })}
        title={error || (disabled ? t.shell.primeroOneAuth : t.comun.notificaciones)}
        onClick={onToggle}
        className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/35 bg-transparent text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10c98a] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:w-9"
      >
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" />
          <path d="M10 20a2 2 0 0 0 4 0" />
        </svg>
        {unreadCount > 0 && <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-[#0d1f33] bg-[#10c98a] px-1 text-[10px] font-bold text-[#0d1f33]">{unreadCount}</span>}
      </button>
      {open && (
        <div id="toolbar-notifications-dropdown" className="fixed inset-x-2 top-14 z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto rounded-lg border border-[#dbe3ec] bg-white p-2 text-sm text-[#0d1f33] shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-72">
          <h2 className="border-b border-[#dbe3ec] px-2 py-2 font-bold">{t.comun.notificaciones}</h2>
          {displayedRecoveryCount > 0 && (
            <Link href="/admin/recuperacion" className="block border-b border-[#dbe3ec] px-2 py-2 font-semibold text-amber-900 hover:bg-[#5885b1]/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1b3d66]">
              {displayedRecoveryCount} {displayedRecoveryCount === 1 ? t.shell.recuperacionUna : t.shell.recuperacionVarias}
              {!localMode && <span className="ml-1 text-xs font-normal">{t.shell.ejemplo}</span>}
            </Link>
          )}
          {error && <p role="alert" className="border-b border-[#dbe3ec] px-2 py-2 text-xs">{error}</p>}
          {displayedItems.length === 0 && displayedRecoveryCount === 0
            ? <p className="px-2 py-2 text-xs">{t.shell.sinNotificaciones}</p>
            : displayedItems.map((item) => (
              <div key={item.id} className="border-b border-[#dbe3ec] px-2 py-2 last:border-0">
                {!localMode && <span className="mb-1 block text-[10px] text-[#3d5670]">{t.shell.ejemplo}</span>}
                <p className="font-bold">{item.title}</p>
                <p className="text-xs">{item.body}</p>
              </div>
            ))}
        </div>
      )}
    </>
  );
}
