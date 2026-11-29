"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Panel, StatusBadge } from "@/components/ui";
import { contarDemo, leerDemo } from "@/lib/demo-mensajes";
import { formatoFechaHora, formatoTiempoEspera } from "@/lib/fechas";

type Resumen = { ultimo: string; autor: string; sinLeer: number; espera: string };

export default function DemoConversaciones() {
  const [resumen, setResumen] = useState<Resumen | null>(null);
  useEffect(() => {
    const cargar = () => {
      const { mensajes } = leerDemo();
      const ultimo = mensajes[mensajes.length - 1];
      if (!ultimo) { setResumen(null); return; }
      const ultimaRespuesta = mensajes.filter((item) => item.autor_rol === "coordinador_idc").at(-1)?.created_at ?? "";
      const pendiente = mensajes.find((item) => item.autor_rol === "cliente" && item.created_at > ultimaRespuesta);
      setResumen({
        ultimo: formatoFechaHora(ultimo.created_at),
        autor: ultimo.autor_rol === "cliente" ? "Cliente" : "IDC",
        sinLeer: contarDemo(mensajes, "coordinador_idc"),
        espera: pendiente ? formatoTiempoEspera(pendiente.created_at, Date.now()) : "Sin respuesta pendiente",
      });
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
  }, []);
  return <Panel title={<span>Conversaciones por expediente <StatusBadge>Ejemplo</StatusBadge></span>}>
    <div className="rounded bg-white p-3 text-sm">
      <Link href="/gestor#dudas" className="font-bold underline">IDC-2026-021</Link>
      <p>Cliente de ejemplo</p>
      {resumen && <><p>Último mensaje: {resumen.autor} · {resumen.ultimo}</p><p>{resumen.sinLeer} sin leer · Espera: {resumen.espera}</p></>}
    </div>
  </Panel>;
}
