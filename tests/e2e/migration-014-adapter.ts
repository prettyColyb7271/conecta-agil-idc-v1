import { retryZohoDelivery } from "@/lib/zoho/adapter";

const id = process.argv[2];
if (!id) throw new Error("Se requiere el id ficticio de outbox.");

async function main(): Promise<void> {
  const result = await retryZohoDelivery(id);
  if (result.status !== "enviado") {
    throw new Error(`El adaptador dejó la fila como ${result.status}: ${result.last_error ?? "sin detalle"}.`);
  }
  console.log("MIGRATION_014_ADAPTER_OK");
}

main().catch((error: unknown) => {
  console.error("No se pudo enviar la tarea migrada:", error instanceof Error ? error.message : "error desconocido");
  process.exitCode = 1;
});
