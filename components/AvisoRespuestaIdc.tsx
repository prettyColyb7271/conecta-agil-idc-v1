"use client";

import { useEffect, useState } from "react";
import { MessageBox } from "@/components/ui";
import { estaEnHorario, siguienteApertura } from "@/lib/contacto";
import { useContactoIdc } from "@/lib/contacto-client";
import { useT } from "@/components/useT";
import { fmt } from "@/lib/i18n";

// Solo informa al cliente: nunca bloquea el envío.
export default function AvisoRespuestaIdc({ modoDemo }: { modoDemo: boolean }) {
  const { t, idioma } = useT();
  const c = t.chat;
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
  const apertura = fuera ? siguienteApertura(datos, ahora, inhabiles, idioma) : null;
  const horas = datos.respuestaHorasHabiles;
  return (
    <div data-aviso-respuesta className="shrink-0 space-y-2">
      {horas && <p className="text-sm font-bold">{fmt(c.respondemos, { horas, unidad: horas === 1 ? c.horaHabil : c.horasHabiles })}</p>}
      {fuera && (
        <MessageBox tone="warning">
          {c.fueraHorario} {apertura ? `${fmt(c.responderemos, { cuando: apertura })} ` : ""}{c.seGuarda}
        </MessageBox>
      )}
    </div>
  );
}
