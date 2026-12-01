"use client";

import Link from "next/link";
import { useContactoIdc, type DatosContacto } from "@/lib/contacto-client";
import { hayContacto, telHref, textoHorario, whatsappHref } from "@/lib/contacto";

const enlace = "font-semibold underline";

function Enlaces({ datos }: { datos: DatosContacto }) {
  return (
    <>
      {datos.telefono && <a href={telHref(datos.telefono)} className={enlace}>Tel. {datos.telefono}</a>}
      {datos.whatsapp && <a href={whatsappHref(datos.whatsapp)} target="_blank" rel="noopener noreferrer" className={enlace}>WhatsApp {datos.whatsapp}</a>}
      {datos.correo && <a href={`mailto:${datos.correo}`} className={enlace}>{datos.correo}</a>}
    </>
  );
}

export default function PieContacto({ variante = "app" }: { variante?: "app" | "auth" }) {
  const datos = useContactoIdc();
  if (!datos || !hayContacto(datos)) return null;
  if (variante === "auth") {
    return (
      <p data-pie-contacto="auth" className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        {datos.telefono && <a href={telHref(datos.telefono)} className={enlace}>Tel. {datos.telefono}</a>}
        {datos.correo && <a href={`mailto:${datos.correo}`} className={enlace}>{datos.correo}</a>}
      </p>
    );
  }
  const horario = textoHorario(datos);
  return (
    <footer data-pie-contacto="app" className="mt-6 space-y-1 border-t border-[#8fb0d1] pt-3 text-xs text-[#0d1f33]">
      <p className="font-bold">Contacto IDC</p>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Enlaces datos={datos} />
        <Link href="/privacidad" className={enlace}>Aviso de privacidad</Link>
      </p>
      {horario && <p>{horario} (hora de Hermosillo)</p>}
    </footer>
  );
}

export function ContactoAyuda() {
  const datos = useContactoIdc();
  if (!datos || !hayContacto(datos)) return null;
  const horario = textoHorario(datos);
  return (
    <div data-contacto-ayuda className="mt-1 space-y-1 border-t border-[#dbe3ec] px-2 py-2">
      <p className="font-semibold">Contacto</p>
      <p className="flex flex-col gap-1 text-xs"><Enlaces datos={datos} /></p>
      {horario && <p className="text-xs">{horario} (hora de Hermosillo)</p>}
    </div>
  );
}
