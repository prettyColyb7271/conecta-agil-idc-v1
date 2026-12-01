import type { Metadata } from "next";
import Link from "next/link";
import PaginaError, { botonErrorCls } from "@/components/PaginaError";
import { getT } from "@/lib/i18n/servidor";

export const metadata: Metadata = { title: "Página no encontrada · Conecta Ágil" };

export default async function NotFound() {
  const { t } = await getT();
  const e = t.errores;
  return (
    <PaginaError titulo={e.noEncontramosPagina} texto={e.direccionInvalida} ariaLabel={e.volverInicio}>
      <Link href="/" className={botonErrorCls}>{e.volverInicio}</Link>
    </PaginaError>
  );
}
