"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageBox, Panel, SmallButton, StatusBadge } from "@/components/ui";
import preguntas from "@/content/dudas-frecuentes.json";
import { formatoFechaHora } from "@/lib/fechas";
import { enviarDemo, marcarDemo } from "@/lib/demo-mensajes";
import AvisoRespuestaIdc from "@/components/AvisoRespuestaIdc";

type Role = "cliente" | "coordinador_idc";
type Mensaje = { id: string; autor_rol: Role; autor_nombre: string; cuerpo: string; created_at: string; otro_leyo: boolean };
type Respuesta = { mensajes?: Mensaje[]; mensaje?: Mensaje; leidos?: string[]; error?: string };
const sinMarca = (texto: string) => texto.replace("[CONFIRMAR con IDC] ", "");
const inicio = "1970-01-01T00:00:00.000Z";

export default function ChatExpediente({ expedienteId, role, modoDemo = false, compacto = false }: {
  expedienteId: string;
  role: Role;
  modoDemo?: boolean;
  compacto?: boolean;
}) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [noLeidos, setNoLeidos] = useState(0);
  const [soloLectura, setSoloLectura] = useState(false);
  const cursor = useRef(inicio);
  const abierto = useRef(false);
  const consultando = useRef(false);
  const activo = useRef(true);
  const logRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const url = `/api/expedientes/${encodeURIComponent(expedienteId)}/mensajes`;

  const cargar = useCallback(async () => {
    if (document.visibilityState !== "visible" || consultando.current) return;
    consultando.current = true;
    try {
      if (modoDemo) {
        const estado = marcarDemo(role, expedienteId);
        if (activo.current) {
          if (!estado.disponible) setSoloLectura(true);
          setMensajes(estado.mensajes.map((item) => ({
            ...item, otro_leyo: item.autor_rol === "cliente" ? item.leido_idc : item.leido_cliente,
          })));
        }
        return;
      }
      const primera = !abierto.current;
      if (primera) {
        const contadorResponse = await fetch("/api/mensajes/no-leidos");
        if (!contadorResponse.ok) throw new Error("No fue posible consultar los mensajes no leídos.");
        const contador = await contadorResponse.json() as { expedientes: Array<{ expedienteId: string; noLeidos: number }> };
        if (activo.current) setNoLeidos(contador.expedientes.find((item) => item.expedienteId === expedienteId)?.noLeidos ?? 0);
      }
      const response = await fetch(primera ? url : `${url}?desde=${encodeURIComponent(cursor.current)}`);
      const data = await response.json() as Respuesta;
      if (!response.ok || !Array.isArray(data.mensajes)) throw new Error(data.error ?? "No fue posible consultar los mensajes.");
      if (!activo.current) return;
      const nuevos = data.mensajes;
      if (nuevos.length) cursor.current = nuevos[nuevos.length - 1].created_at;
      setMensajes((previos) => {
        const ids = new Set(previos.map((item) => item.id));
        const leidos = new Set(data.leidos ?? []);
        return [...previos, ...nuevos.filter((item) => !ids.has(item.id))]
          .map((item) => leidos.has(item.id) && !item.otro_leyo ? { ...item, otro_leyo: true } : item);
      });
      abierto.current = true;
      if (primera || nuevos.some((item) => item.autor_rol !== role)) {
        const leidos = await fetch(url, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "leer" }) });
        if (!leidos.ok) throw new Error("No fue posible marcar los mensajes como leídos.");
        if (activo.current) {
          setNoLeidos(0);
          window.dispatchEvent(new Event("conecta-mensajes-actualizados"));
        }
      }
      if (activo.current) setError("");
    } catch (causa) {
      if (activo.current) setError(causa instanceof Error ? causa.message : "No fue posible consultar los mensajes.");
    } finally {
      consultando.current = false;
    }
  }, [expedienteId, modoDemo, role, url]);

  useEffect(() => {
    activo.current = true;
    const inicial = window.setTimeout(() => { void cargar(); }, 0);
    const timer = window.setInterval(() => { void cargar(); }, 15000);
    const visible = () => { if (document.visibilityState === "visible") void cargar(); };
    document.addEventListener("visibilitychange", visible);
    if (modoDemo) window.addEventListener("storage", visible);
    return () => {
      activo.current = false;
      window.clearTimeout(inicial);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      if (modoDemo) window.removeEventListener("storage", visible);
    };
  }, [cargar, modoDemo]);

  useEffect(() => {
    const scrollable = compacto ? scrollRef.current : logRef.current;
    if (scrollable) scrollable.scrollTop = scrollable.scrollHeight;
  }, [compacto, mensajes]);

  async function enviar() {
    if (enviando || soloLectura || !texto.trim()) return;
    const sensible = /[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}/i.test(texto) ||
      /[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d/i.test(texto) || /(^|\D)\d{18}(?!\d)/.test(texto);
    if (sensible && !window.confirm("Parece que escribiste un RFC/CURP/CLABE. ¿Seguro que quieres enviarlo por aquí?")) return;
    setEnviando(true);
    setError("");
    try {
      if (modoDemo) {
        const estado = enviarDemo(role, texto, expedienteId);
        if (!estado.disponible) {
          setSoloLectura(true);
          setMensajes(estado.mensajes.map((item) => ({
            ...item, otro_leyo: item.autor_rol === "cliente" ? item.leido_idc : item.leido_cliente,
          })));
          return;
        }
        setTexto("");
        await cargar();
        return;
      }
      const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cuerpo: texto }) });
      const data = await response.json() as Respuesta;
      if (!response.ok) throw new Error(data.error ?? "No fue posible enviar el mensaje.");
      setTexto("");
      window.dispatchEvent(new Event("conecta-mensajes-actualizados"));
      await cargar();
    } catch (causa) {
      setError(causa instanceof Error ? causa.message : "No fue posible enviar el mensaje.");
    } finally {
      setEnviando(false);
    }
  }

  const preguntasFrecuentes = role !== "cliente" ? null : compacto ? (
    <details data-faq-section className="shrink-0 rounded bg-white p-2 text-sm">
      <summary className="cursor-pointer font-bold">Preguntas frecuentes</summary>
      <div className="mt-2 space-y-2">
        {preguntas.map((item) => (
          <details key={item.pregunta} data-faq-question className="rounded bg-white p-2 text-sm">
            <summary className="cursor-pointer font-bold">{sinMarca(item.pregunta)}</summary>
            <p className="mt-1">{sinMarca(item.respuesta)}</p>
          </details>
        ))}
      </div>
    </details>
  ) : (
    <div className="space-y-2">
      {preguntas.map((item) => (
        <details key={item.pregunta} className="rounded bg-white p-2 text-sm">
          <summary className="cursor-pointer font-bold">{sinMarca(item.pregunta)}</summary>
          <p className="mt-1">{sinMarca(item.respuesta)}</p>
        </details>
      ))}
    </div>
  );
  const registroMensajes = (
    <div ref={logRef} role="log" aria-live="polite" aria-label="Mensajes del expediente"
      className={`space-y-2 ${compacto ? "" : "max-h-96 overflow-y-auto"}`}>
      {mensajes.map((mensaje) => (
        <div key={mensaje.id} className={`flex ${mensaje.autor_rol === role ? "justify-end" : "justify-start"}`}>
          <div className="max-w-[85%] rounded bg-white p-2 text-sm">
            <p className="text-xs font-bold">{mensaje.autor_rol === "cliente" ? "Cliente" : "IDC"} · {mensaje.autor_nombre} · {formatoFechaHora(mensaje.created_at)}</p>
            <p className="whitespace-pre-wrap break-words">{mensaje.cuerpo}</p>
            {mensaje.autor_rol === role && <p className="text-xs">{mensaje.otro_leyo ? "Leído" : "Enviado"}</p>}
          </div>
        </div>
      ))}
    </div>
  );
  const zonaConversacion = (
    <>
      {modoDemo && <p className="text-sm font-bold">Demo: los mensajes se guardan solo en este navegador</p>}
      {modoDemo && soloLectura && <MessageBox>Almacenamiento no disponible; conversación de ejemplo en solo lectura.</MessageBox>}
      {preguntasFrecuentes}
      {registroMensajes}
    </>
  );
  const contenido = (
    <div className={compacto ? "flex min-h-0 flex-1 flex-col gap-2 p-2.5" : "space-y-2"}>
      {role === "cliente" && <AvisoRespuestaIdc modoDemo={modoDemo} />}
      {compacto
        ? <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto">{zonaConversacion}</div>
        : zonaConversacion}
      <p className="text-sm font-bold">No compartas INE, RFC, contraseñas ni datos bancarios aquí; súbelos en Documentos.</p>
      {role === "coordinador_idc" && <label className="block text-sm font-bold">Respuesta rápida
        <select className="mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 text-sm font-normal" defaultValue="" onChange={(event) => { if (event.target.value) setTexto(event.target.value); event.target.value = ""; }}>
          <option value="">Selecciona una respuesta</option>
          {preguntas.map((item) => <option key={item.pregunta} value={sinMarca(item.respuesta)}>{sinMarca(item.pregunta)}</option>)}
        </select>
      </label>}
      <form className={compacto ? "shrink-0 space-y-2 border-t border-[#8fb0d1] pt-2" : "space-y-2"}
        onSubmit={(event) => { event.preventDefault(); void enviar(); }}>
        <label className="block text-sm font-bold">Mensaje
          <textarea value={texto} maxLength={2000} disabled={soloLectura}
            onChange={(event) => setTexto(event.target.value)}
            onKeyDown={(event) => { if (event.ctrlKey && event.key === "Enter") { event.preventDefault(); void enviar(); } }}
            rows={3} className="mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 text-sm font-normal" />
        </label>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs">{[...texto].length} / 2000</p>
          <SmallButton type="submit" disabled={soloLectura || enviando || !texto.trim()}>{enviando ? "Enviando…" : "Enviar"}</SmallButton>
        </div>
        {error && <MessageBox tone="error">{error}</MessageBox>}
      </form>
    </div>
  );
  if (compacto) return contenido;
  return (
    <div id="dudas">
        <Panel title={<span>{role === "cliente" ? "Dudas sobre tu expediente" : "Dudas del cliente"} {modoDemo && <StatusBadge>Ejemplo</StatusBadge>} {noLeidos > 0 && <StatusBadge>{noLeidos} sin leer</StatusBadge>}</span>}>
          {contenido}
        </Panel>
    </div>
  );
}
