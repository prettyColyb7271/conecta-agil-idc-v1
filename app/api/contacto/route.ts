import { NextResponse } from "next/server";
import { connection } from "next/server";
import archivo from "@/content/contacto-idc.json";
import { getAppMode } from "@/lib/adapters/config";
import { validarContacto, type ContactoIdc } from "@/lib/contacto";
import { diasInhabilesConfigurados } from "@/lib/plazos-db";

// Solo para pruebas E2E; nunca se configura fuera de la suite.
const FICTICIO: ContactoIdc = {
  telefono: "662 000 0000",
  whatsapp: "662 000 0001",
  correo: "contacto@ejemplo.invalid",
  direccion: "",
  horario: [{ dias: [1, 2, 3, 4, 5], desde: "09:00", hasta: "18:00" }],
  respuestaHorasHabiles: 4,
};

export async function GET() {
  await connection();
  const datos = process.env.E2E_CONTACTO_FICTICIO === "1"
    ? FICTICIO
    : validarContacto(archivo, (mensaje) => console.warn(`[contacto] ${mensaje}`));
  let diasInhabiles: string[] = [];
  if (datos.horario.length && getAppMode() === "local") {
    try { diasInhabiles = diasInhabilesConfigurados(); } catch { diasInhabiles = []; }
  }
  return NextResponse.json({ ...datos, diasInhabiles }, { headers: { "Cache-Control": "public, max-age=60" } });
}
