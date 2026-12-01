"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import ChatExpediente from "@/components/ChatExpediente";
import { DEMO_CONVERSACIONES, leerDemo } from "@/lib/demo-mensajes";
import { formatoFechaHora, formatoTiempoEspera } from "@/lib/fechas";
import { useMensajesNoLeidos } from "@/lib/mensajes-no-leidos-client";
import styles from "@/components/ChatFlotante.module.css";
import { useT } from "@/components/useT";
import { fmt } from "@/lib/i18n";

type Role = "cliente" | "coordinador_idc";
type Filtro = "mios" | "todos";
type Conversacion = {
  id: string;
  folio: string;
  cliente: string;
  asignado_a_mi: boolean;
  ultimo_at: string | null;
  ultimo_rol: "cliente" | "coordinador_idc" | null;
  no_leidos: number;
  espera_desde: string | null;
  espera: string | null;
};
type ExpedienteCliente = { id: string; folio: string; gestor_nombre: string | null };
type Guardado = { role: Role; open: boolean; view: "lista" | "conversacion"; conversationId: string | null; filtro: Filtro };
type Props = { role: Role; disabled: boolean; modoDemo: boolean };

const STORAGE_KEY = "conecta-chat-flotante";
const vacioGuardado = (role: Role): Guardado => ({ role, open: false, view: "lista", conversationId: null, filtro: "mios" });

function iniciales(nombre: string) {
  return nombre.replace(/\(.*?\)|Tu Gestor IDC:/g, "").trim().split(/\s+/).slice(0, 2).map((parte) => parte[0] ?? "").join("").toUpperCase();
}

function esGuardado(value: unknown): value is Guardado {
  if (!value || typeof value !== "object") return false;
  const saved = value as Record<string, unknown>;
  return (saved.role === "cliente" || saved.role === "coordinador_idc") && typeof saved.open === "boolean" &&
    (saved.view === "lista" || saved.view === "conversacion") &&
    (saved.conversationId === null || typeof saved.conversationId === "string") &&
    (saved.filtro === "mios" || saved.filtro === "todos");
}

export default function ChatFlotante({ role, disabled, modoDemo }: Props) {
  const { t } = useT();
  const pathname = usePathname();
  const unread = useMensajesNoLeidos(role, modoDemo, disabled);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"lista" | "conversacion">("lista");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("mios");
  const [query, setQuery] = useState("");
  const [conversaciones, setConversaciones] = useState<Conversacion[]>([]);
  const [expedientesCliente, setExpedientesCliente] = useState<ExpedienteCliente[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      let restored = vacioGuardado(role);
      try {
        const raw = sessionStorage.getItem(STORAGE_KEY);
        const parsed: unknown = raw ? JSON.parse(raw) : null;
        if (esGuardado(parsed) && parsed.role === role) restored = parsed;
      } catch {
        restored = vacioGuardado(role);
      }
      setOpen(restored.open);
      setView(restored.view);
      setConversationId(restored.conversationId);
      setFiltro(restored.filtro);
      setHydrated(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [role]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ role, open, view, conversationId, filtro } satisfies Guardado));
    } catch {
      // Storage is optional; the current window remains usable for this page.
    }
  }, [conversationId, filtro, hydrated, open, role, view]);

  useEffect(() => {
    if (!hydrated || role !== "coordinador_idc" || pathname !== "/gestor") return;
    const timer = window.setTimeout(() => {
      const expedienteId = new URLSearchParams(window.location.search).get("expediente");
      if (!expedienteId) return;
      setConversationId(expedienteId);
      setView("conversacion");
      setOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [hydrated, pathname, role]);

  const abrirMensajes = useCallback((event: Event) => {
    const detail = (event as CustomEvent<{ expedienteId?: string }>).detail;
    if (role === "coordinador_idc") {
      if (detail?.expedienteId) {
        setConversationId(detail.expedienteId);
        setView("conversacion");
      } else {
        setConversationId(null);
        setView("lista");
      }
    }
    setOpen(true);
    setError("");
  }, [role]);

  useEffect(() => {
    window.addEventListener("conecta-abrir-mensajes", abrirMensajes);
    return () => window.removeEventListener("conecta-abrir-mensajes", abrirMensajes);
  }, [abrirMensajes]);

  useEffect(() => {
    if (!hydrated || !open) return;
    const frame = window.requestAnimationFrame(() => {
      const target = view === "conversacion"
        ? dialogRef.current?.querySelector<HTMLTextAreaElement>("textarea")
        : dialogRef.current?.querySelector<HTMLInputElement>("input[type='search']") ??
          dialogRef.current?.querySelector<HTMLButtonElement>("button[data-conversation-item]");
      target?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [conversationId, conversaciones.length, expedientesCliente.length, hydrated, loading, open, role, view]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        window.setTimeout(() => buttonRef.current?.focus(), 0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open || role !== "cliente") return;
    let active = true;
    async function cargarExpedientes() {
      try {
        let rows: ExpedienteCliente[];
        if (modoDemo) {
          rows = DEMO_CONVERSACIONES.slice(0, 1).map((item) => ({
            id: item.id, folio: item.folio, gestor_nombre: item.gestor,
          }));
        } else {
          const response = await fetch("/api/expedientes");
          const data = await response.json() as { expedientes?: Array<{ id: string; folio: string; gestor_nombre?: string | null }>; error?: string };
          if (!response.ok || !Array.isArray(data.expedientes)) throw new Error(data.error ?? t.shell.errorExpedientes);
          rows = data.expedientes.map(({ id, folio, gestor_nombre }) => ({ id, folio, gestor_nombre: gestor_nombre ?? null }));
        }
        if (!active) return;
        setExpedientesCliente(rows);
        if (conversationId && rows.some((item) => item.id === conversationId)) setView("conversacion");
        else if (rows.length === 1) {
          setConversationId(rows[0].id);
          setView("conversacion");
        } else {
          setConversationId(null);
          setView("lista");
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : t.shell.errorExpedientes);
      } finally {
        if (active) setLoading(false);
      }
    }
    const timer = window.setTimeout(() => {
      setError("");
      setLoading(true);
      void cargarExpedientes();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [conversationId, modoDemo, open, role, t.shell.errorExpedientes]);

  useEffect(() => {
    if (!open || role !== "coordinador_idc" || !modoDemo) return;
    const timer = window.setTimeout(() => {
      const items = DEMO_CONVERSACIONES.map((item) => {
        const mensajes = leerDemo(item.id).mensajes;
        const ultimo = mensajes.at(-1);
        const respuesta = mensajes.filter((message) => message.autor_rol === "coordinador_idc").at(-1)?.created_at;
        const pendiente = mensajes.find((message) => message.autor_rol === "cliente" && (!respuesta || message.created_at > respuesta));
        return {
          id: item.id, folio: item.folio, cliente: item.cliente, asignado_a_mi: item.asignado_a_mi,
          ultimo_at: ultimo?.created_at ?? null, ultimo_rol: ultimo?.autor_rol ?? null,
          no_leidos: unread.expedientes[item.id] ?? 0, espera_desde: pendiente?.created_at ?? null,
          espera: pendiente ? formatoTiempoEspera(pendiente.created_at, Date.now()) : null,
        } satisfies Conversacion;
      }).filter((item) => view === "conversacion" || filtro === "todos" || item.asignado_a_mi)
        .filter((item) => view === "conversacion" || !query.trim() || `${item.cliente} ${item.folio}`.toLowerCase().includes(query.trim().toLowerCase()));
      setConversaciones(items);
      setError("");
      setLoading(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [filtro, modoDemo, open, query, role, unread.expedientes, view]);

  useEffect(() => {
    if (!open || role !== "coordinador_idc" || modoDemo) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const filtros: Filtro[] = view === "conversacion" && conversationId ? ["mios", "todos"] : [filtro];
        const responses = await Promise.all(filtros.map(async (selectedFilter) => {
          const params = new URLSearchParams({ filtro: selectedFilter, q: view === "lista" ? query : "" });
          const response = await fetch(`/api/mensajes/conversaciones?${params}`);
          const data = await response.json() as { conversaciones?: Conversacion[]; error?: string };
          if (!response.ok || !Array.isArray(data.conversaciones)) throw new Error(data.error ?? t.shell.errorConversaciones);
          return data.conversaciones;
        }));
        if (active) {
          const merged = new Map(responses.flat().map((item) => [item.id, item]));
          setConversaciones([...merged.values()]);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : t.shell.errorConversaciones);
      } finally {
        if (active) setLoading(false);
      }
    }, 120);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [conversationId, filtro, modoDemo, open, query, role, view, t.shell.errorConversaciones]);

  if (disabled || (role === "cliente" && pathname === "/portal/mensajes") ||
    (role === "coordinador_idc" && pathname === "/gestor/mensajes")) return null;

  const selectedManager = conversaciones.find((item) => item.id === conversationId);
  const selectedClient = expedientesCliente.find((item) => item.id === conversationId);
  const title = role === "cliente"
    ? fmt(t.shell.tuGestor, { nombre: selectedClient?.gestor_nombre ?? (modoDemo ? t.shell.gestorEjemplo : t.shell.roles.coordinador_idc) })
    : selectedManager?.cliente ?? (modoDemo ? t.shell.clienteEjemplo : t.comun.mensajes);
  const folio = role === "cliente" ? selectedClient?.folio : selectedManager?.folio;
  const total = unread.total ?? 0;

  function cerrar() {
    setOpen(false);
    window.setTimeout(() => buttonRef.current?.focus(), 0);
  }

  function seleccionar(id: string) {
    setConversationId(id);
    setView("conversacion");
    setError("");
  }

  function regresar() {
    setView("lista");
    setQuery("");
  }

  return (
    <>
      <button ref={buttonRef} type="button" data-chat-flotante className={styles.button} aria-expanded={open}
        aria-controls="mensajes-flotantes-dialog" aria-label={fmt(t.shell.abrirMensajes, { n: total })}
        title={unread.error ? t.shell.errorMensajes : t.comun.mensajes}
        onClick={() => { if (open) cerrar(); else { setOpen(true); setError(""); } }}>
        <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M4 5h16v11H9l-5 4V5Z" />
        </svg>
        {total > 0 && <span className={styles.badge} aria-hidden="true">{total}</span>}
      </button>
      <div id="mensajes-flotantes-dialog" ref={dialogRef} data-chat-flotante className={styles.window} role="dialog" aria-label={t.comun.mensajes} hidden={!open}>
        {view === "lista" ? (
          <>
            <header className={styles.header}>
              <div className={styles.title}>
                <strong>{t.comun.mensajes}</strong>
                <small>{role === "coordinador_idc" ? t.shell.conversacionesClientes : t.shell.eligeExpediente}</small>
              </div>
              {modoDemo && <span className={styles.example}>{t.shell.ejemplo}</span>}
              <button type="button" className={styles.iconButton} aria-label={t.shell.cerrarMensajes} onClick={cerrar}>×</button>
            </header>
            <div className={styles.content}>
              {role === "coordinador_idc" && <>
                <label className="font-bold" htmlFor="buscar-conversaciones">{t.shell.buscarClienteFolio}</label>
                <input id="buscar-conversaciones" className={styles.search} type="search" value={query}
                  onChange={(event) => setQuery(event.target.value)} placeholder={t.shell.ejemploBuscar} />
                <div className={styles.filters} role="group" aria-label={t.shell.filtroConversaciones}>
                  <button type="button" className={styles.filter} aria-pressed={filtro === "mios"} onClick={() => setFiltro("mios")}>{t.shell.misClientes}</button>
                  <button type="button" className={styles.filter} aria-pressed={filtro === "todos"} onClick={() => setFiltro("todos")}>{t.shell.todos}</button>
                </div>
              </>}
              {modoDemo && <p className={styles.notice}>{t.shell.avisoDemoMensajes}</p>}
              {unread.error && <p role="status" className={styles.error}>{t.shell.errorContadorChat}</p>}
              {error && <p role="alert" className={styles.error}>{error}</p>}
              {loading && <p className={styles.empty}>{t.shell.cargandoConversaciones}</p>}
              {!loading && role === "coordinador_idc" && !conversaciones.length && <p className={styles.empty}>{t.shell.sinConversaciones}</p>}
              {!loading && role === "cliente" && !expedientesCliente.length && !error && <p className={styles.empty}>{t.shell.sinExpedientes}</p>}
              {role === "coordinador_idc" && conversaciones.map((item) => (
                <button key={item.id} type="button" className={styles.conversation} data-conversation-item onClick={() => seleccionar(item.id)}>
                  <span className={styles.avatar} aria-hidden="true">{iniciales(item.cliente)}</span>
                  <span className={styles.details}>
                    <strong>{item.cliente}</strong>
                    <small>{item.folio}{item.asignado_a_mi ? "" : t.shell.otroResponsable}</small>
                  </span>
                  <span className={styles.meta}>
                    <span>{item.ultimo_at ? formatoFechaHora(item.ultimo_at) : t.shell.sinMensajes}</span>
                    {item.no_leidos > 0 && <span className={styles.unread}>{item.no_leidos}</span>}
                    {item.espera && <span className={styles.wait}>{fmt(t.shell.espera, { tiempo: item.espera })}</span>}
                  </span>
                </button>
              ))}
              {role === "cliente" && expedientesCliente.map((item) => (
                <button key={item.id} type="button" className={styles.conversation} data-conversation-item onClick={() => seleccionar(item.id)}>
                  <span className={styles.details}><strong>{item.folio}</strong></span>
                  {(unread.expedientes[item.id] ?? 0) > 0 && <span className={styles.unread}>{unread.expedientes[item.id]}</span>}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <header className={styles.header}>
              {(role === "coordinador_idc" || expedientesCliente.length > 1) &&
                <button type="button" className={styles.back} aria-label={t.shell.volverLista} onClick={regresar}>‹</button>}
              <div className={styles.title}>
                <strong>{title}</strong>
                {folio && <small>{folio}</small>}
              </div>
              {modoDemo && <span className={styles.example}>{t.shell.ejemplo}</span>}
              {role === "coordinador_idc" && conversationId &&
                <Link className={styles.expedienteLink} href={`/gestor?expediente=${encodeURIComponent(conversationId)}`}>{t.shell.verExpediente}</Link>}
              <button type="button" className={styles.iconButton} aria-label={t.shell.cerrarMensajes} onClick={cerrar}>×</button>
            </header>
            {conversationId
              ? <ChatExpediente key={`${role}:${conversationId}:${modoDemo}`} expedienteId={conversationId} role={role} modoDemo={modoDemo} compacto />
              : <div className={styles.content}><p className={styles.empty}>{t.shell.seleccionaExpediente}</p></div>}
          </>
        )}
      </div>
    </>
  );
}
