"use client";

import { useState } from "react";
import ChatExpediente from "@/components/ChatExpediente";
import { EmptyState, Panel } from "@/components/ui";

type Expediente = { id: string; folio: string };

export default function SelectorMensajes({ expedientes, inicial }: { expedientes: Expediente[]; inicial?: string }) {
  const [seleccion, setSeleccion] = useState(() =>
    expedientes.find((item) => item.id === inicial)?.id ?? (expedientes.length === 1 ? expedientes[0].id : ""));
  if (!expedientes.length) return <EmptyState>No tienes expedientes disponibles.</EmptyState>;
  return <>
    {expedientes.length > 1 && <Panel title="Elige un expediente">
      <label className="block text-sm font-bold">Expediente
        <select value={seleccion} onChange={(event) => setSeleccion(event.target.value)} className="mt-1 block w-full rounded border border-[#1b3d66] bg-white px-2 py-1 text-sm font-normal">
          <option value="">Selecciona un expediente</option>
          {expedientes.map((item) => <option key={item.id} value={item.id}>{item.folio}</option>)}
        </select>
      </label>
    </Panel>}
    {seleccion && <ChatExpediente key={seleccion} expedienteId={seleccion} role="cliente" />}
  </>;
}
