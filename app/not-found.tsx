import type { Metadata } from "next";
import Link from "next/link";
import PaginaError, { botonErrorCls } from "@/components/PaginaError";

export const metadata: Metadata = { title: "Página no encontrada · Conecta Ágil" };

export default function NotFound() {
  return (
    <PaginaError titulo="No encontramos esta página" texto="La dirección no existe o ya no está disponible. Revisa que esté bien escrita.">
      <Link href="/" className={botonErrorCls}>Volver al inicio</Link>
    </PaginaError>
  );
}
