"use client";

import Link from "next/link";
import PaginaError, { botonErrorCls } from "@/components/PaginaError";
import { useT } from "@/components/useT";

export default function ErrorPagina({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useT();
  const e = t.errores;
  return (
    <PaginaError
      titulo={e.algoSalioMal}
      texto={e.problemaMostrar}
      ariaLabel={e.volverInicio}
    >
      <button type="button" onClick={() => reset()} className={botonErrorCls}>{e.intentarDeNuevo}</button>
      <Link href="/" className={botonErrorCls}>{e.volverInicio}</Link>
      {error.digest && <p className="w-full text-xs">{e.codigoReferencia} {error.digest}</p>}
    </PaginaError>
  );
}
