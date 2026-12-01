"use client";

import { useEffect, useState } from "react";
import { useT } from "@/components/useT";
import { formatoFechaHora } from "@/lib/fechas";

export function BotonImprimir() {
  const { t } = useT();
  return (
    <button type="button" onClick={() => window.print()} className="rounded-md border border-[#1b3d66] bg-white px-3 py-2 text-xs font-semibold text-[#0d1f33] hover:bg-slate-50">
      {t.reportes.imprimir}
    </button>
  );
}

// Se actualiza al imprimir para que la hoja lleve la hora real de impresión (Hermosillo).
export function FechaImpresion() {
  const [texto, setTexto] = useState("");
  useEffect(() => {
    const actualizar = () => setTexto(formatoFechaHora(new Date()));
    actualizar();
    window.addEventListener("beforeprint", actualizar);
    return () => window.removeEventListener("beforeprint", actualizar);
  }, []);
  return <span data-fecha-impresion>{texto}</span>;
}
