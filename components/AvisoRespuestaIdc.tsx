"use client";

import { useEffect, useState } from "react";
import { MessageBox } from "@/components/ui";
import { estaEnHorario, siguienteApertura } from "@/lib/contacto";
import { useContactoIdc } from "@/lib/contacto-client";

// Solo informa al cliente: nunca bloquea el envío.
export default function AvisoRespuestaIdc({ modoDemo }: { modoDemo: boolean }) {
  const datos = useContactoIdc();
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const reloj = window.setInterval(() => setAhora(new Date()), 60_000);
    return () => window.clearInterval(reloj);
  }, []);
  if (!datos) return null;
  const inhabiles = modoDemo ? [] : datos.diasInhabiles;
  const fuera = datos.horario.length > 0 && !estaEnHorario(datos, ahora, inhabiles);
  if (!datos.respuestaHorasHabiles && !fuera) return null;
  const apertura = fuera ? siguienteApertura(datos, ahora, inhabiles) : null;
  const horas = datos.respuestaHorasHabiles;
  return (
    <div data-aviso-respuesta className="shrink-0 space-y-2">
      {horas && <p className="text-sm font-bold">Te respondemos en menos de {horas} {horas === 1 ? "hora hábil" : "horas hábiles"}</p>}
      {fuera && (
        <MessageBox tone="warning">
          Estamos fuera de horario. {apertura ? `Te responderemos ${apertura}. ` : ""}Tu mensaje se guarda y le llega a tu Gestor IDC.
        </MessageBox>
      )}
    </div>
  );
}
