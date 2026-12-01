"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ResultadoBusqueda } from "@/lib/listado-expedientes";
import { useT } from "@/components/useT";

// Solo coordinador_idc y solo en pantallas >= 768 px (en celular se usa el buscador de /gestor/expedientes).
export default function BuscadorGestor({ disabled }: { disabled: boolean }) {
  const router = useRouter();
  const { t } = useT();
  const idLista = useId();
  const contenedor = useRef<HTMLDivElement>(null);
  const [texto, setTexto] = useState("");
  const [resultados, setResultados] = useState<ResultadoBusqueda[] | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(-1);
  const [error, setError] = useState(false);

  useEffect(() => {
    const consulta = texto.trim();
    if (consulta.length < 2) return;
    const control = new AbortController();
    const temporizador = window.setTimeout(async () => {
      try {
        const respuesta = await fetch(`/api/gestor/buscar?q=${encodeURIComponent(consulta)}`, { signal: control.signal });
        if (!respuesta.ok) throw new Error("busqueda");
        const datos = await respuesta.json() as { resultados: ResultadoBusqueda[] };
        setResultados(datos.resultados.slice(0, 8));
        setError(false);
        setActivo(-1);
        setAbierto(true);
      } catch (fallo) {
        if ((fallo as Error).name === "AbortError") return;
        setResultados(null);
        setError(true);
        setAbierto(true);
      }
    }, 250);
    return () => {
      window.clearTimeout(temporizador);
      control.abort();
    };
  }, [texto]);

  useEffect(() => {
    if (!abierto) return;
    const cerrarAlHacerClicFuera = (evento: PointerEvent) => {
      if (!contenedor.current?.contains(evento.target as Node)) setAbierto(false);
    };
    const cerrarConEscape = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setAbierto(false);
    };
    document.addEventListener("pointerdown", cerrarAlHacerClicFuera);
    document.addEventListener("keydown", cerrarConEscape);
    return () => {
      document.removeEventListener("pointerdown", cerrarAlHacerClicFuera);
      document.removeEventListener("keydown", cerrarConEscape);
    };
  }, [abierto]);

  const visibles = abierto && texto.trim().length >= 2 ? resultados : null;

  function abrirResultado(resultado: ResultadoBusqueda) {
    setAbierto(false);
    setTexto("");
    router.push(`/gestor?expediente=${encodeURIComponent(resultado.id)}`);
  }

  function alPulsar(evento: React.KeyboardEvent<HTMLInputElement>) {
    if (evento.key === "ArrowDown" && visibles?.length) {
      evento.preventDefault();
      setActivo((actual) => (actual + 1) % visibles.length);
    } else if (evento.key === "ArrowUp" && visibles?.length) {
      evento.preventDefault();
      setActivo((actual) => (actual <= 0 ? visibles.length - 1 : actual - 1));
    } else if (evento.key === "Enter") {
      evento.preventDefault();
      if (visibles && activo >= 0 && visibles[activo]) abrirResultado(visibles[activo]);
      else if (visibles?.some((item) => item.folio.toLowerCase() === texto.trim().toLowerCase())) {
        abrirResultado(visibles.find((item) => item.folio.toLowerCase() === texto.trim().toLowerCase())!);
      } else if (texto.trim()) {
        setAbierto(false);
        router.push(`/gestor/expedientes?q=${encodeURIComponent(texto.trim())}`);
      }
    }
  }

  return (
    <div ref={contenedor} data-buscador-gestor className="relative hidden shrink-0 md:block">
      <input
        type="search"
        role="combobox"
        aria-label={t.shell.buscarFolioCliente}
        aria-autocomplete="list"
        aria-expanded={Boolean(visibles) || (abierto && error)}
        aria-controls={idLista}
        aria-activedescendant={activo >= 0 ? `${idLista}-${activo}` : undefined}
        placeholder={t.shell.buscarFolioCliente}
        title={disabled ? t.shell.primeroOneAuth : undefined}
        disabled={disabled}
        maxLength={80}
        value={texto}
        onChange={(evento) => {
          setTexto(evento.target.value);
          if (evento.target.value.trim().length < 2) {
            setAbierto(false);
            setResultados(null);
            setError(false);
          }
        }}
        onFocus={() => { if (resultados && texto.trim().length >= 2) setAbierto(true); }}
        onKeyDown={alPulsar}
        className="h-9 w-[220px] rounded-full border border-white/35 bg-transparent px-3 text-sm text-white placeholder:text-white/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#10c98a] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      />
      {abierto && (visibles || error) && (
        <div id={idLista} role="listbox" aria-label={t.shell.resultadosBusqueda} className="absolute left-0 top-full z-50 mt-2 w-72 rounded-lg border border-[#dbe3ec] bg-white p-1 text-sm text-[#0d1f33] shadow-lg">
          {error && <p role="status" className="px-2 py-2">{t.shell.errorBuscar}</p>}
          {!error && !visibles?.length && <p role="status" className="px-2 py-2">{t.shell.sinResultados}</p>}
          {!error && visibles?.map((resultado, indice) => (
            <button
              key={resultado.id}
              id={`${idLista}-${indice}`}
              type="button"
              role="option"
              aria-selected={indice === activo}
              onClick={() => abrirResultado(resultado)}
              className={`block w-full rounded px-2 py-2 text-left hover:bg-[#5885b1]/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1b3d66] ${indice === activo ? "bg-[#5885b1]/25" : ""}`}
            >
              <span className="block font-bold">{resultado.folio}</span>
              <span className="block">{resultado.cliente_nombre}</span>
              <span className="block text-xs text-[#3d5670]">{resultado.gate}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
