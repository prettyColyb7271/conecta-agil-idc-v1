"use client";

import { useEffect, useState } from "react";
import { contarDemoPorExpediente, leerDemo } from "@/lib/demo-mensajes";

export type MensajesNoLeidos = {
  total: number | null;
  expedientes: Record<string, number>;
  error: boolean;
};

type Role = "cliente" | "coordinador_idc";
type Store = {
  role: Role;
  modoDemo: boolean;
  state: MensajesNoLeidos;
  listeners: Set<(state: MensajesNoLeidos) => void>;
  timer?: number;
  inFlight: boolean;
  refresh: () => void;
};

const stores = new Map<string, Store>();
const vacio: MensajesNoLeidos = { total: null, expedientes: {}, error: false };

function publicar(store: Store, state: MensajesNoLeidos) {
  store.state = state;
  store.listeners.forEach((listener) => listener(state));
}

async function actualizar(store: Store) {
  if (store.inFlight || document.visibilityState !== "visible") return;
  store.inFlight = true;
  try {
    if (store.modoDemo) {
      const estado = leerDemo();
      const expedientes = estado.disponible ? contarDemoPorExpediente(estado.mensajes, store.role) : {};
      publicar(store, {
        total: Object.values(expedientes).reduce((sum, count) => sum + count, 0),
        expedientes,
        error: false,
      });
      return;
    }

    const response = await fetch("/api/mensajes/no-leidos");
    if (!response.ok) throw new Error("No fue posible consultar los mensajes no leídos.");
    const data = await response.json() as { expedientes?: Array<{ expedienteId: string; noLeidos: number }> };
    if (!Array.isArray(data.expedientes)) throw new Error("La respuesta del contador no es válida.");
    const expedientes = Object.fromEntries(data.expedientes.map((item) => [item.expedienteId, item.noLeidos]));
    publicar(store, {
      total: data.expedientes.reduce((sum, item) => sum + item.noLeidos, 0),
      expedientes,
      error: false,
    });
  } catch {
    publicar(store, { ...store.state, error: true });
  } finally {
    store.inFlight = false;
  }
}

function obtenerStore(role: Role, modoDemo: boolean): Store {
  const key = `${role}:${modoDemo ? "demo" : "local"}`;
  let store = stores.get(key);
  if (!store) {
    store = { role, modoDemo, state: vacio, listeners: new Set(), inFlight: false, refresh: () => undefined };
    store.refresh = () => { void actualizar(store!); };
    stores.set(key, store);
  }
  return store;
}

function suscribir(role: Role, modoDemo: boolean, listener: (state: MensajesNoLeidos) => void) {
  const store = obtenerStore(role, modoDemo);
  store.listeners.add(listener);
  listener(store.state);
  if (store.listeners.size === 1) {
    store.refresh();
    store.timer = window.setInterval(store.refresh, 15000);
    document.addEventListener("visibilitychange", store.refresh);
    window.addEventListener("conecta-mensajes-actualizados", store.refresh);
    if (modoDemo) window.addEventListener("storage", store.refresh);
  }
  return () => {
    store.listeners.delete(listener);
    if (store.listeners.size === 0) {
      window.clearInterval(store.timer);
      store.timer = undefined;
      document.removeEventListener("visibilitychange", store.refresh);
      window.removeEventListener("conecta-mensajes-actualizados", store.refresh);
      if (modoDemo) window.removeEventListener("storage", store.refresh);
    }
  };
}

export function useMensajesNoLeidos(role: Role, modoDemo: boolean, disabled: boolean) {
  const [state, setState] = useState<MensajesNoLeidos>(vacio);
  useEffect(() => {
    if (disabled) return;
    return suscribir(role, modoDemo, setState);
  }, [disabled, modoDemo, role]);
  return disabled ? vacio : state;
}
