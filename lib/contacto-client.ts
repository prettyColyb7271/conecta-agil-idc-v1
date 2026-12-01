"use client";

import { useEffect, useState } from "react";
import { CONTACTO_VACIO, validarContacto, type ContactoIdc } from "@/lib/contacto";

export type DatosContacto = ContactoIdc & { diasInhabiles: string[] };

let consulta: Promise<DatosContacto | null> | null = null;

// Una sola consulta por carga de la página; si falla, no se muestra nada.
function cargar(): Promise<DatosContacto | null> {
  consulta ??= fetch("/api/contacto")
    .then(async (respuesta) => {
      if (!respuesta.ok) return null;
      const cuerpo = await respuesta.json() as Record<string, unknown>;
      const dias = Array.isArray(cuerpo.diasInhabiles) ? cuerpo.diasInhabiles.filter((dia): dia is string => typeof dia === "string") : [];
      return { ...CONTACTO_VACIO, ...validarContacto(cuerpo), diasInhabiles: dias };
    })
    .catch(() => null);
  return consulta;
}

export function useContactoIdc(): DatosContacto | null {
  const [datos, setDatos] = useState<DatosContacto | null>(null);
  useEffect(() => {
    let vigente = true;
    void cargar().then((resultado) => { if (vigente) setDatos(resultado); });
    return () => { vigente = false; };
  }, []);
  return datos;
}
