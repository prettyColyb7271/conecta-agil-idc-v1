"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, RefObject, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Role } from "@/data/mock";
import { clearSession, useSession } from "@/lib/session";
import NotificationsBell from "@/components/NotificationsBell";
import MensajesMenu from "@/components/MensajesMenu";
import BuscadorGestor from "@/components/BuscadorGestor";
import ChatFlotante from "@/components/ChatFlotante";
import PieContacto, { ContactoAyuda } from "@/components/PieContacto";
import { useMensajesNoLeidos } from "@/lib/mensajes-no-leidos-client";
import preguntasFrecuentes from "@/content/dudas-frecuentes.json";
import { useTema } from "@/lib/tema";
import { useT } from "@/components/useT";
import { fmt, formatoFechaLarga } from "@/lib/i18n";
import preguntasFrecuentesEn from "@/content/dudas-frecuentes.en.json";
import { usePrefs } from "@/components/prefs";

const NAV: Record<Role, { href: string; label: string }[]> = {
  cliente: [
    { href: "/portal", label: "Inicio" },
    { href: "/portal/mensajes", label: "Mensajes" },
    { href: "/portal/formatos", label: "Formatos CFE" },
    { href: "/cuenta", label: "Mi cuenta" },
    { href: "/seguridad", label: "Mi seguridad" },
  ],
  coordinador_idc: [
    { href: "/gestor", label: "Inicio" },
    { href: "/gestor/mensajes", label: "Mensajes" },
    { href: "/gestor/expedientes", label: "Expedientes" },
    { href: "/gestor/clientes", label: "Clientes" },
    { href: "/gestor/reportes", label: "Reportes" },
    { href: "/gestor/proyectos", label: "Proyectos" },
    { href: "/gestor/usuarios", label: "Usuarios" },
    { href: "/cuenta", label: "Mi cuenta" },
    { href: "/seguridad", label: "Mi seguridad" },
  ],
  gestor_tramites_cfe: [{ href: "/seguridad", label: "Mi seguridad" }],
  admin_seguridad: [
    { href: "/admin", label: "Inicio" },
    { href: "/admin/usuarios", label: "Cuentas" },
    { href: "/admin/recuperacion", label: "Recuperación de acceso" },
    { href: "/admin/incidentes", label: "Seguridad e incidentes" },
    { href: "/admin/accesos", label: "Auditoría" },
    { href: "/admin/integraciones", label: "Integraciones" },
    { href: "/admin/almacenamiento", label: "Almacenamiento" },
    { href: "/admin/configuracion", label: "Configuración" },
    { href: "/seguridad", label: "Mi seguridad" },
  ],
};

const ADDRESS = "Tepic 46, Palo Verde, 83280, Hermosillo, Sonora, México.";
type ToolbarDropdown = "notifications" | "help" | "account";
type MessageRole = Extract<Role, "cliente" | "coordinador_idc">;

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0] ?? "").join("").toUpperCase();
}

function sinMarca(text: string) {
  return text.replace("[CONFIRMAR con IDC] ", "");
}

function MessagesToolbarButton({
  role,
  modoDemo,
  disabled,
  buttonRef,
  onOpenChat,
}: {
  role: MessageRole;
  modoDemo: boolean;
  disabled: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onOpenChat: () => void;
}) {
  const { t } = useT();
  const unread = useMensajesNoLeidos(role, modoDemo, disabled);
  const count = unread.total ?? 0;
  return (
    <button
      ref={buttonRef}
      type="button"
      disabled={disabled}
      aria-label={fmt(t.shell.mensajesSinLeer, { n: count })}
      title={unread.error ? t.shell.errorMensajes : t.comun.mensajes}
      onClick={onOpenChat}
      className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/35 bg-transparent text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10c98a] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M4 5h16v11H9l-5 4V5Z" />
      </svg>
      {count > 0 && <span aria-hidden="true" className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-[#0d1f33] bg-[#10c98a] px-1 text-[10px] font-bold text-[#0d1f33]">{count}</span>}
      {unread.error && <span className="sr-only" role="status">{t.shell.errorContador}</span>}
    </button>
  );
}

function formatNow(d: Date, idioma: "es" | "en") {
  if (idioma === "en") return formatoFechaLarga(d, "en");
  const timeZone = "America/Hermosillo";
  const wd = d.toLocaleDateString("es-MX", { timeZone, weekday: "long" });
  const month = d.toLocaleDateString("es-MX", { timeZone, month: "long" });
  const day = d.toLocaleDateString("es-MX", { timeZone, day: "2-digit" });
  const year = d.toLocaleDateString("es-MX", { timeZone, year: "numeric" });
  const time = d.toLocaleTimeString("es-MX", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
  return `${wd.charAt(0).toUpperCase() + wd.slice(1)} ${month} ${day} del ${year} a las ${time}`;
}

// Fecha corta para pantallas < 640 px: «30/11/2026» y «6:54 p.m.» en dos renglones.
function formatCorta(d: Date, idioma: "es" | "en") {
  const locale = idioma === "en" ? "en-US" : "es-MX";
  const timeZone = "America/Hermosillo";
  const fecha = d.toLocaleDateString(locale, { timeZone, day: "2-digit", month: "2-digit", year: "numeric" });
  const hora = d.toLocaleTimeString(locale, { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s|\u202f/g, " ").replace(/a\.\s?m\./i, "a.m.").replace(/p\.\s?m\./i, "p.m.");
  return { dia: fecha, hora };
}

// Reloj que se actualiza cada 30 s. null en el servidor y antes de montar.
let clockNow: Date | null = null;
function subscribeClock(callback: () => void) {
  clockNow = new Date();
  const id = setInterval(() => {
    clockNow = new Date();
    callback();
  }, 30000);
  return () => clearInterval(id);
}
function useClock() {
  return useSyncExternalStore(subscribeClock, () => clockNow, () => null);
}

export default function AppShell({ role, children, navigationDisabled = false }: { role: Role; children: ReactNode; navigationDisabled?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const session = useSession();
  const now = useClock();
  const { tema, alternarTema } = useTema();
  const { t, idioma } = useT();
  const { apply } = usePrefs();
  const etiqueta = (label: string) => t.shell.nav[label as keyof typeof t.shell.nav] ?? label;
  const localMode = process.env.NEXT_PUBLIC_MODO === "local";
  const [openDropdown, setOpenDropdown] = useState<ToolbarDropdown | null>(null);
  const iconGroupRef = useRef<HTMLDivElement>(null);
  const notificationButtonRef = useRef<HTMLButtonElement>(null);
  const helpButtonRef = useRef<HTMLButtonElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const messageButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!openDropdown) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!iconGroupRef.current?.contains(event.target as Node)) setOpenDropdown(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      const trigger = openDropdown === "notifications"
        ? notificationButtonRef
        : openDropdown === "help" ? helpButtonRef : accountButtonRef;
      trigger.current?.focus();
      setOpenDropdown(null);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [accountButtonRef, helpButtonRef, notificationButtonRef, openDropdown]);

  async function cerrarSesion() {
    if (localMode) {
      try {
        const response = await fetch("/api/auth/logout", {
          method: "POST",
          headers: { "content-type": "application/json" },
        });
        if (!response.ok) {
          window.alert(t.shell.errorCerrarSesion);
          return;
        }
      } catch {
        window.alert(t.shell.sinConexion);
        return;
      }
    }
    setOpenDropdown(null);
    clearSession();
    router.replace("/");
    router.refresh();
  }

  function abrirDropdown(dropdown: ToolbarDropdown) {
    setOpenDropdown((current) => current === dropdown ? null : dropdown);
  }

  function abrirChat() {
    setOpenDropdown(null);
    window.dispatchEvent(new Event("conecta-abrir-mensajes"));
  }

  function cambiarIdioma() {
    setOpenDropdown(null);
    apply(tema === "oscuro", idioma === "en" ? "es" : "en");
    router.refresh();
  }

  // Protección DEMO: sin sesión (o con otro rol) regresa al login
  useEffect(() => {
    if (session === undefined) return;
    if (!localMode && (!session || session.role !== role)) router.replace("/");
  }, [localMode, session, role, router]);

  return (
    <div className="flex min-h-screen flex-col bg-[#dbe8f5]">
      {/* Encabezado */}
      <header className="flex items-center justify-between gap-2 bg-[#0d1f33] px-2 py-2 text-white sm:gap-4 sm:px-4">
        <div className="px-1 py-1 sm:px-2">
          <Image src="/logo_blanco_1.png" alt="IDC Sistemas Eléctricos" width={384} height={183} className="h-7 w-auto sm:h-8" priority />
        </div>
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
          {role === "coordinador_idc" && <BuscadorGestor disabled={navigationDisabled} />}
          <div ref={iconGroupRef} className="flex shrink-0 items-center gap-1">
            <div className="relative">
              <NotificationsBell
                localMode={localMode}
                role={role}
                disabled={navigationDisabled}
                open={openDropdown === "notifications"}
                buttonRef={notificationButtonRef}
                onToggle={() => abrirDropdown("notifications")}
              />
            </div>
            {(role === "cliente" || role === "coordinador_idc") && (
              <MessagesToolbarButton
                role={role}
                modoDemo={!localMode}
                disabled={navigationDisabled}
                buttonRef={messageButtonRef}
                onOpenChat={abrirChat}
              />
            )}
            {(role === "cliente" || role === "coordinador_idc") && (
              <div className="relative">
                <button
                  ref={helpButtonRef}
                  type="button"
                  disabled={navigationDisabled}
                  aria-haspopup="true"
                  aria-expanded={openDropdown === "help"}
                  aria-controls="toolbar-help-dropdown"
                  aria-label={t.comun.ayuda}
                  title={navigationDisabled ? t.shell.primeroOneAuth : t.comun.ayuda}
                  onClick={() => abrirDropdown("help")}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/35 bg-transparent text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10c98a] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7" />
                    <path d="M12 17h.01" />
                  </svg>
                </button>
                {openDropdown === "help" && (
                  <div id="toolbar-help-dropdown" className="fixed inset-x-2 top-14 z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto rounded-lg border border-[#dbe3ec] bg-white p-2 text-sm text-[#0d1f33] shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-72">
                    {role === "cliente"
                      ? <Link href="/portal/mensajes" onClick={() => setOpenDropdown(null)} className="block border-b border-[#dbe3ec] px-2 py-2 font-semibold hover:bg-[#5885b1]/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1b3d66]">{t.shell.preguntasFrecuentes}</Link>
                      : (
                        <details className="border-b border-[#dbe3ec] px-2 py-2">
                          <summary className="cursor-pointer font-semibold">{t.shell.preguntasFrecuentes}</summary>
                          <div className="mt-2 space-y-2">
                            {(idioma === "en" ? preguntasFrecuentesEn : preguntasFrecuentes).map((item) => (
                              <details key={item.pregunta} className="rounded border border-[#dbe3ec] p-2">
                                <summary className="cursor-pointer font-semibold">{sinMarca(item.pregunta)}</summary>
                                <p className="mt-1">{sinMarca(item.respuesta)}</p>
                              </details>
                            ))}
                          </div>
                        </details>
                      )}
                    <button
                      type="button"
                      onClick={abrirChat}
                      className="w-full px-2 py-2 text-left font-semibold hover:bg-[#5885b1]/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1b3d66]"
                    >
                      {t.shell.escribenos}
                    </button>
                    <ContactoAyuda />
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              data-tema-toggle
              aria-label={tema === "oscuro" ? t.shell.modoClaro : t.shell.modoOscuro}
              aria-pressed={tema === "oscuro"}
              title={tema === "oscuro" ? t.shell.modoClaro : t.shell.modoOscuro}
              onClick={alternarTema}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/35 bg-transparent text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10c98a] focus-visible:outline-offset-2"
            >
              {tema === "oscuro" ? (
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </svg>
              ) : (
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z" />
                </svg>
              )}
            </button>
            <button
              type="button"
              aria-label={t.barra.cambiarIdioma}
              title={t.barra.cambiarIdioma}
              onClick={cambiarIdioma}
              className="hidden h-9 w-9 shrink-0 place-items-center rounded-full border border-white/35 bg-transparent text-[10px] font-bold text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10c98a] focus-visible:outline-offset-2 sm:grid"
            >
              <span aria-hidden="true">{idioma === "en" ? "ES" : "EN"}</span>
            </button>
            <div className="relative">
              <button
                ref={accountButtonRef}
                type="button"
                aria-haspopup="true"
                aria-expanded={openDropdown === "account"}
                aria-controls="toolbar-account-dropdown"
                aria-label={fmt(t.shell.menuDe, { nombre: session?.name ?? t.shell.roles[role] })}
                onClick={() => abrirDropdown("account")}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/55 bg-[#1b3d66] text-xs font-bold text-white hover:bg-[#254d7e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10c98a] focus-visible:outline-offset-2"
              >
                {initials(session?.name ?? "") || "?"}
              </button>
              {openDropdown === "account" && (
                <div id="toolbar-account-dropdown" className="fixed inset-x-2 top-14 z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto rounded-lg border border-[#dbe3ec] bg-white p-2 text-sm text-[#0d1f33] shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-72">
                  <div className="border-b border-[#dbe3ec] px-2 py-2">
                    <p className="font-bold">{session?.name ?? t.shell.roles[role]}</p>
                    <p className="text-xs text-[#3d5670]">{t.shell.roles[role]}</p>
                  </div>
                  {NAV[role].some((item) => item.href === "/cuenta") && (
                    navigationDisabled
                      ? <span aria-disabled="true" title={t.shell.primeroOneAuth} className="block cursor-not-allowed border-b border-[#dbe3ec] px-2 py-2 text-[#0d1f33]/50">{t.comun.miCuenta}</span>
                      : <Link href="/cuenta" onClick={() => setOpenDropdown(null)} className="block border-b border-[#dbe3ec] px-2 py-2 hover:bg-[#5885b1]/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1b3d66]">{t.comun.miCuenta}</Link>
                  )}
                  {navigationDisabled
                    ? <span aria-disabled="true" title={t.shell.primeroOneAuth} className="block cursor-not-allowed border-b border-[#dbe3ec] px-2 py-2 text-[#0d1f33]/50">{t.comun.miSeguridad}</span>
                    : <Link href="/seguridad" onClick={() => setOpenDropdown(null)} className="block border-b border-[#dbe3ec] px-2 py-2 hover:bg-[#5885b1]/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1b3d66]">{t.comun.miSeguridad}</Link>}
                  <button type="button" aria-label={t.barra.cambiarIdioma} onClick={cambiarIdioma} className="block w-full border-b border-[#dbe3ec] px-2 py-2 text-left hover:bg-[#5885b1]/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1b3d66] sm:hidden">{idioma === "en" ? "Español" : "English"}</button>
                  <button type="button" onClick={cerrarSesion} className="w-full px-2 py-2 text-left font-semibold hover:bg-[#5885b1]/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1b3d66]">{t.comun.cerrarSesion}</button>
                </div>
              )}
            </div>
          </div>
          <span aria-hidden="true" className="hidden h-8 w-px shrink-0 bg-white/25 sm:block" />
          <div className="min-w-0 max-w-[100px] text-right text-[10px] leading-tight sm:max-w-none sm:text-xs">
            <p data-fecha-corta className="font-bold sm:hidden">
              <span className="block whitespace-nowrap">{now ? formatCorta(now, idioma).dia : "\u00A0"}</span>
              <span className="block whitespace-nowrap">{now ? formatCorta(now, idioma).hora : "\u00A0"}</span>
            </p>
            <p data-fecha-larga className="hidden break-words font-bold sm:block">{now ? formatNow(now, idioma) : "\u00A0"}</p>
            <p className="hidden text-slate-300 sm:block">{ADDRESS}</p>
          </div>
        </div>
      </header>

      <div className="flex flex-1 flex-col md:flex-row">
        {/* Barra lateral */}
        <aside className="flex w-full flex-col gap-3 bg-[#1b3d66] p-4 text-white md:w-56">
          <div>
            <p className="text-xl font-extrabold leading-tight">Conecta<br />Ágil</p>
            <p className="mt-4 text-lg font-bold">{session?.name ?? "\u00A0"}</p>
            <p className="text-sm text-slate-300">{t.shell.roles[role]}</p>
          </div>

          <nav className="flex flex-wrap gap-2 md:flex-col">
            {NAV[role].map((item) => {
              const active = pathname === item.href;
              if (item.label === "Mensajes" && (role === "cliente" || role === "coordinador_idc")) {
                return <MensajesMenu key={item.href} role={role} disabled={navigationDisabled} modoDemo={!localMode} />;
              }
              if (navigationDisabled) {
                return (
                  <span
                    key={item.href}
                    aria-disabled="true"
                    title={t.shell.primeroOneAuth}
                    className="cursor-not-allowed rounded border border-white/40 px-3 py-1 text-sm text-white/60"
                  >
                    {etiqueta(item.label)}
                  </span>
                );
              }
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded border border-white/60 px-3 py-1 text-sm ${active ? "bg-[#10c98a] font-bold text-[#0d1f33]" : "hover:bg-white/10"}`}
                >
                  {etiqueta(item.label)}
                </Link>
              );
            })}
          </nav>
          {role === "cliente" && (
            <Link href="/privacidad" className="mt-2 text-sm font-semibold underline md:mt-auto">{t.shell.avisoPrivacidad}</Link>
          )}
          {navigationDisabled && <p className="text-xs text-amber-100">{t.shell.primeroOneAuth}</p>}

          <button
            onClick={cerrarSesion}
            className="mt-2 rounded border border-white px-3 py-1 text-sm hover:bg-white/10 md:mt-auto"
          >
            {t.shell.cerrarSesionLateral}
          </button>
        </aside>

        <main className="min-w-0 flex-1 space-y-3 p-4 text-[#0d1f33]">{children}<PieContacto /></main>
      </div>
      {(role === "cliente" || role === "coordinador_idc") &&
        <ChatFlotante role={role} disabled={navigationDisabled} modoDemo={!localMode} />}
    </div>
  );
}
