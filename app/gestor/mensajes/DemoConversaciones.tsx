"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/components/useT";
import { fmt } from "@/lib/i18n";
import { Panel, StatusBadge } from "@/components/ui";
import { contarDemo, DEMO_CONVERSACIONES, leerDemo } from "@/lib/demo-mensajes";
import { formatoFechaHora, formatoTiempoEspera } from "@/lib/fechas";

type Resumen = { id: string; folio: string; cliente: string; ultimo: string; autor: string; sinLeer: number; espera: string };

export default function DemoConversaciones() {
  const { t } = useT();
  const g = t.gestor;
  const [resumenes, setResumenes] = useState<Resumen[]>([]);
  useEffect(() => {
    const cargar = () => {
      const { mensajes } = leerDemo();
      setResumenes(DEMO_CONVERSACIONES.map((conversacion) => {
        const mensajesExpediente = mensajes.filter((item) => (item.expediente_id ?? "exp-demo") === conversacion.id);
        const ultimo = mensajesExpediente.at(-1);
        const ultimaRespuesta = mensajesExpediente.filter((item) => item.autor_rol === "coordinador_idc").at(-1)?.created_at ?? "";
        const pendiente = mensajesExpediente.find((item) => item.autor_rol === "cliente" && item.created_at > ultimaRespuesta);
        return {
          ...conversacion,
          ultimo: ultimo ? formatoFechaHora(ultimo.created_at) : g.sinMensajes,
          autor: ultimo?.autor_rol === "cliente" ? g.autorCliente : g.autorIdc,
          sinLeer: contarDemo(mensajesExpediente, "coordinador_idc"),
          espera: pendiente ? formatoTiempoEspera(pendiente.created_at, Date.now()) : g.sinRespuestaPendiente,
        };
      }));
    };
    const inicial = window.setTimeout(cargar, 0);
    const timer = window.setInterval(cargar, 15000);
    window.addEventListener("storage", cargar);
    window.addEventListener("conecta-mensajes-actualizados", cargar);
    return () => {
      window.clearTimeout(inicial);
      window.clearInterval(timer);
      window.removeEventListener("storage", cargar);
      window.removeEventListener("conecta-mensajes-actualizados", cargar);
    };
  }, [g.sinMensajes, g.autorCliente, g.autorIdc, g.sinRespuestaPendiente]);
  return <Panel title={<span>{g.conversacionesPorExpediente} <StatusBadge>{g.ejemplo}</StatusBadge></span>}>
    <div className="space-y-2">
      {resumenes.map((item) => <div key={item.id} className="rounded bg-white p-3 text-sm">
        <Link href={`/gestor?expediente=${encodeURIComponent(item.id)}`} className="font-bold underline">{item.folio}</Link>
        <p>{item.cliente}</p>
        <p>{fmt(g.ultimoMensaje, { autor: item.autor, cuando: item.ultimo })}</p>
        <p>{fmt(g.sinLeerEspera, { n: item.sinLeer, espera: item.espera })}</p>
      </div>)}
    </div>
  </Panel>;
}
