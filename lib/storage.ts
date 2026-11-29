"use client";

import { useSyncExternalStore } from "react";

// Avisa a los componentes suscritos cuando cambia algo en localStorage desde esta pestaña.
const listeners = new Set<() => void>();
const memoria = new Map<string, string>();
const cambiosEnMemoria = new Set<string>();

export function readStorage(key: string): string | null {
  if (cambiosEnMemoria.has(key)) return memoria.get(key) ?? null;
  try {
    const value = localStorage.getItem(key);
    if (value === null) memoria.delete(key);
    else memoria.set(key, value);
    return value;
  } catch {
    return memoria.get(key) ?? null;
  }
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

export function writeStorage(key: string, value: string) {
  memoria.set(key, value);
  try { localStorage.setItem(key, value); cambiosEnMemoria.delete(key); } catch { cambiosEnMemoria.add(key); }
  listeners.forEach((l) => l());
}

export function removeStorage(key: string) {
  memoria.delete(key);
  try { localStorage.removeItem(key); cambiosEnMemoria.delete(key); } catch { cambiosEnMemoria.add(key); }
  listeners.forEach((l) => l());
}

// undefined en el servidor y durante la hidratación: "todavía no se sabe".
// null: no hay dato guardado.
export function useStoredRaw(key: string): string | null | undefined {
  return useSyncExternalStore(
    subscribe,
    () => readStorage(key),
    () => undefined,
  );
}
