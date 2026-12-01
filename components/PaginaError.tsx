import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Panel } from "@/components/ui";

export const botonErrorCls = "inline-flex rounded-md bg-[#5885b1] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#3d6a99]";

export default function PaginaError({ titulo, texto, children, ariaLabel = "Volver al inicio" }: { titulo: string; texto: string; children?: ReactNode; ariaLabel?: string }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#dbe8f5]">
      <header className="flex items-center bg-[#0d1f33] px-2 py-2 text-white sm:px-4">
        <Link href="/" aria-label={ariaLabel}>
          <Image src="/logo_blanco_1.png" alt="IDC Sistemas Eléctricos" width={384} height={183} className="h-7 w-auto sm:h-8" priority />
        </Link>
      </header>
      <main className="flex flex-1 items-start justify-center p-4 sm:p-8">
        <div className="w-full max-w-[560px]">
          <Panel title={titulo}>
            <p className="text-sm">{texto}</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">{children}</div>
          </Panel>
        </div>
      </main>
    </div>
  );
}
