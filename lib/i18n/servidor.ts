import "server-only";
import { cookies } from "next/headers";
import { COOKIE_IDIOMA, diccionarios, normalizarIdioma, type Idioma } from "./index";

export async function getIdioma(): Promise<Idioma> {
  try {
    return normalizarIdioma((await cookies()).get(COOKIE_IDIOMA)?.value);
  } catch {
    return "es";
  }
}

export async function getT() {
  const idioma = await getIdioma();
  return { idioma, t: diccionarios[idioma] };
}
