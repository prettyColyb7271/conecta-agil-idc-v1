"use client";

import { useCallback, useSyncExternalStore } from "react";

export type Tema = "claro" | "oscuro";

export const CLAVE_TEMA = "conecta-tema";

const listeners = new Set<() => void>();

function temaActual(): Tema {
  return document.documentElement.getAttribute("data-tema") === "oscuro" ? "oscuro" : "claro";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useTema(): { tema: Tema; alternarTema: () => void } {
  const tema = useSyncExternalStore<Tema>(subscribe, temaActual, () => "claro");
  const alternarTema = useCallback(() => {
    const siguiente: Tema = temaActual() === "oscuro" ? "claro" : "oscuro";
    if (siguiente === "oscuro") document.documentElement.setAttribute("data-tema", "oscuro");
    else document.documentElement.removeAttribute("data-tema");
    try { localStorage.setItem(CLAVE_TEMA, siguiente); } catch { /* sin almacenamiento: el cambio dura solo esta visita */ }
    listeners.forEach((listener) => listener());
  }, []);
  return { tema, alternarTema };
}
