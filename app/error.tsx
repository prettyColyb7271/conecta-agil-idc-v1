"use client";

import Link from "next/link";
import PaginaError, { botonErrorCls } from "@/components/PaginaError";

export default function ErrorPagina({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <PaginaError
      titulo="Algo salió mal"
      texto="Tuvimos un problema al mostrar esta pantalla. Tus datos no se perdieron. Intenta de nuevo; si sigue pasando, avisa a tu Gestor IDC."
    >
      <button type="button" onClick={() => reset()} className={botonErrorCls}>Intentar de nuevo</button>
      <Link href="/" className={botonErrorCls}>Volver al inicio</Link>
      {error.digest && <p className="w-full text-xs">Código de referencia: {error.digest}</p>}
    </PaginaError>
  );
}
