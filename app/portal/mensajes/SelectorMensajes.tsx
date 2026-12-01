"use client";

import { useState } from "react";
import ChatExpediente from "@/components/ChatExpediente";
import { EmptyState, Panel } from "@/components/ui";
import { useT } from "@/components/useT";

type Expediente = { id: string; folio: string };

export default function SelectorMensajes({ expedientes, inicial }: { expedientes: Expediente[]; inicial?: string }) {
  const { t } = useT();
  const [seleccion, setSeleccion] = useState(() =>
    expedientes.find((item) => item.id === inicial)?.id ?? (expedientes.length === 1 ? expedientes[0].id : ""));
  if (!expedientes.length) return <EmptyState>{t.chat.sinExpedientes}</EmptyState>;
  return <>
    {expedientes.length > 1 && <Panel title={t.chat.eligeExpediente}>
      <label className="block text-sm font-bold">{t.chat.expediente}
        <select value={seleccion} onChange={(event) => setSeleccion(event.target.value)} className="mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 text-sm font-normal">
          <option value="">{t.chat.seleccionaExpediente}</option>
          {expedientes.map((item) => <option key={item.id} value={item.id}>{item.folio}</option>)}
        </select>
      </label>
    </Panel>}
    {seleccion && <ChatExpediente key={seleccion} expedienteId={seleccion} role="cliente" />}
  </>;
}
