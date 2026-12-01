"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/useT";

export type SerieBarra = { key: string; label: string; color: string; sigla?: string };
export type Barra = { id: string; label: string; descripcion: string; valores: number[] };
export type GrupoBarras = { id: string; label: string; barras: Barra[] };

export default function GraficaBarras({ series, grupos, destino, horizontal = false, anchoBarra }: {
  series: SerieBarra[];
  grupos: GrupoBarras[];
  destino?: string;
  horizontal?: boolean;
  anchoBarra?: number;
}) {
  const { t } = useT();
  const scroll = useRef<HTMLDivElement>(null);
  const [posicion, setPosicion] = useState(0);
  useEffect(() => {
    const container = scroll.current;
    const target = container?.querySelector<HTMLElement>(`[data-bar-id="${destino}"]`);
    if (container && target) container.scrollLeft += target.getBoundingClientRect().left - container.getBoundingClientRect().left;
  }, [destino]);
  const max = Math.max(1, ...grupos.flatMap((grupo) => grupo.barras.map((barra) => barra.valores.reduce((sum, value) => sum + value, 0))));

  return (
    <>
      <div ref={scroll} className="overflow-x-scroll touch-pan-x" style={{ scrollbarColor: "#3d6a99 #e2e8f0", scrollbarWidth: "auto" }} aria-label={t.gestor.graficaDesplazable} tabIndex={0}
        onScroll={(event) => {
          const element = event.currentTarget;
          const maxScroll = element.scrollWidth - element.clientWidth;
          setPosicion(maxScroll > 0 ? Math.round(element.scrollLeft / maxScroll * 1000) : 0);
        }}>
        <div className={horizontal ? "w-full" : "flex w-max min-w-full"}>
          {grupos.map((grupo) => (
            <div key={grupo.id} className="border-l border-[#8fb0d1] px-2">
              <p className="text-center text-sm font-bold">{grupo.label}</p>
              <div className={horizontal ? "space-y-2" : "flex"}>
                {grupo.barras.map((barra) => {
                  const total = barra.valores.reduce((sum, value) => sum + value, 0);
                  return (
                    <div key={barra.id} data-bar-id={barra.id} className={horizontal ? "w-full" : "flex w-20 flex-col items-center"} style={!horizontal && anchoBarra ? { width: anchoBarra } : undefined}>
                      {horizontal && <span className="text-xs font-bold">{barra.label}</span>}
                      <div role="img" aria-label={barra.descripcion} title={barra.descripcion} className={horizontal ? "flex h-7 w-full items-center" : "flex h-40 w-full flex-col items-center justify-end"}>
                        {total === 0 ? <span className="text-xs font-semibold">0</span> : (
                          <div className={horizontal ? "flex h-6 overflow-hidden rounded" : "flex w-10 flex-col-reverse overflow-hidden rounded-t"} style={horizontal ? { width: `${total / max * 100}%` } : { height: `${total / max * 100}%`, ...(anchoBarra ? { width: Math.min(40, anchoBarra - 4) } : {}) }}>
                            {series.map((serie, index) => <div key={serie.key} style={{ flex: barra.valores[index], backgroundColor: serie.color }} />)}
                          </div>
                        )}
                      </div>
                      {!horizontal && <span className="mt-1 text-center text-xs font-bold">{barra.label}</span>}
                      <span className="text-center text-[10px]" aria-hidden>
                        {series.map((serie, index) => `${serie.sigla ?? serie.label.charAt(0).toUpperCase()}:${barra.valores[index]}`).join(" ")}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
      {grupos.length > 1 && <label className="mt-2 block text-xs font-semibold">
        Desplazamiento horizontal
        <input type="range" min="0" max="1000" value={posicion} aria-label={t.gestor.graficaDesplazamiento}
          className="block w-full accent-[#3d6a99]" onChange={(event) => {
            const element = scroll.current;
            if (element) element.scrollLeft = Number(event.target.value) / 1000 * (element.scrollWidth - element.clientWidth);
          }} />
      </label>}
      <div className="mt-3 flex flex-wrap gap-3 text-xs font-bold">
        {series.map((serie) => <span key={serie.key} className="flex items-center gap-1"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: serie.color }} aria-hidden />{serie.label} ({serie.sigla ?? serie.label.charAt(0).toUpperCase()})</span>)}
      </div>
      <div className="sr-only">
        <table>
          <caption>Datos de la gráfica</caption>
          <thead><tr><th>Periodo</th>{series.map((serie) => <th key={serie.key}>{serie.label}</th>)}</tr></thead>
          <tbody>{grupos.flatMap((grupo) => grupo.barras.map((barra) => <tr key={barra.id}><th>{grupo.label} {barra.label}</th>{barra.valores.map((value, index) => <td key={series[index].key}>{value}</td>)}</tr>))}</tbody>
        </table>
      </div>
    </>
  );
}
