"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EmptyState, MessageBox, Panel, SmallButton, StatusBadge } from "@/components/ui";
import { formatoFechaHora } from "@/lib/fechas";
import type { StorageIssue, StorageOverview } from "@/lib/storage/local";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = units[0];
  for (let index = 1; value >= 1024 && index < units.length; index += 1) {
    value /= 1024;
    unit = units[index];
  }
  return `${value.toFixed(1)} ${unit}`;
}

function formatDate(value: string): string {
  return formatoFechaHora(value);
}

export default function StoragePanel({
  initialData,
  readOnly = false,
}: {
  initialData: StorageOverview | null;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [backupDirectory, setBackupDirectory] = useState(initialData?.backupDirectory ?? "");
  const [issues, setIssues] = useState<StorageIssue[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);

  async function post(action: string, values: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/almacenamiento", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action, ...values, ...(mfaCode ? { oneAuthCode: mfaCode } : {}) }),
      });
      const result = await response.json() as Record<string, unknown> & { error?: string; mfaRequired?: boolean };
      if (response.status === 428) {
        setMfaRequired(true);
        setError(result.error ?? "Confirma la operación con OneAuth.");
        return null;
      }
      if (!response.ok) throw new Error(result.error ?? "No fue posible completar la operación.");
      setMfaRequired(false);
      setMfaCode("");
      return result;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible completar la operación.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function runIntegrityCheck() {
    const result = await post("integrity");
    if (!result) return;
    const found = Array.isArray(result.issues) ? result.issues as StorageIssue[] : [];
    setIssues(found);
    setNotice(`Revisión terminada: ${typeof result.correct === "number" ? result.correct : 0} archivo(s) correcto(s), ${found.length} problema(s).`);
  }

  async function createBackup() {
    const result = await post("backup");
    if (!result) return;
    setNotice("Respaldo creado y verificado.");
    router.refresh();
  }

  async function saveDirectory() {
    const result = await post("backup_directory", { directory: backupDirectory });
    if (!result || typeof result.directory !== "string") return;
    setBackupDirectory(result.directory);
    setNotice("Carpeta de respaldos actualizada.");
    router.refresh();
  }

  if (readOnly || !initialData) {
    return (
      <div className="space-y-4">
        <MessageBox tone="warning">Modo demostración: no se consulta el almacenamiento local ni se realizan respaldos.</MessageBox>
        <Panel title="Migrar a la nube"><p>Próximamente</p><button disabled className="mt-2 cursor-not-allowed rounded border border-slate-300 px-3 py-2 text-sm text-slate-500">Migrar a la nube</button></Panel>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && <MessageBox tone="error">{error}</MessageBox>}
      {notice && <MessageBox tone="success">{notice}</MessageBox>}
      {mfaRequired && (
        <label className="block max-w-sm text-sm font-medium">
          Código OneAuth (válido durante 5 minutos)
          <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(event) => setMfaCode(event.target.value)} />
        </label>
      )}

      <Panel title="Almacenamiento local">
        <p className="mb-3 text-sm font-medium">{initialData.dataLocation}</p>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded border bg-white p-3"><dt className="text-sm text-slate-600">Base de datos</dt><dd className="font-semibold">{formatBytes(initialData.databaseBytes)}</dd></div>
          <div className="rounded border bg-white p-3"><dt className="text-sm text-slate-600">Documentos</dt><dd className="font-semibold">{formatBytes(initialData.documentBytes)}</dd></div>
          <div className="rounded border bg-white p-3"><dt className="text-sm text-slate-600">Espacio libre</dt><dd className="font-semibold">{formatBytes(initialData.freeBytes)}</dd></div>
          <div className="rounded border bg-white p-3"><dt className="text-sm text-slate-600">Archivos registrados en disco</dt><dd className="font-semibold">{initialData.fileCount}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-slate-600">La vista no incluye nombres, contenido ni enlaces para abrir o descargar documentos.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <SmallButton onClick={() => void runIntegrityCheck()} disabled={busy}>{busy ? "Revisando…" : "Revisar integridad"}</SmallButton>
          <SmallButton onClick={() => void createBackup()} disabled={busy}>{busy ? "Procesando…" : "Respaldar ahora"}</SmallButton>
        </div>
        {issues && (
          <div className="mt-4 rounded border border-slate-200 bg-white p-3">
            <h3 className="font-semibold">Resultado de integridad</h3>
            {issues.length === 0 ? <p className="mt-2 text-sm">Todos los archivos registrados están correctos.</p> : (
              <ul className="mt-2 divide-y divide-slate-200 text-sm">
                {issues.map((issue, index) => (
                  <li key={`${issue.folio}-${issue.requirementCode}-${issue.kind}-${index}`} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{issue.folio} · {issue.requirementCode}</span>
                    <StatusBadge tone="negative">{issue.kind.replaceAll("_", " ")}</StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Panel>

      <Panel title="Uso por folio">
        {initialData.byFolio.length === 0 ? <EmptyState>Aún no hay documentos almacenados.</EmptyState> : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead><tr className="border-b"><th className="p-2">Folio</th><th className="p-2">Archivos</th><th className="p-2">Tamaño total</th></tr></thead>
              <tbody>{initialData.byFolio.map((row) => <tr key={row.folio} className="border-b"><td className="p-2">{row.folio}</td><td className="p-2">{row.fileCount}</td><td className="p-2">{formatBytes(row.sizeBytes)}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel title="Respaldos">
        <label className="block text-sm font-medium">Carpeta de destino
          <input className="mt-1 w-full rounded border border-slate-300 px-3 py-2" value={backupDirectory} onChange={(event) => setBackupDirectory(event.target.value)} />
        </label>
        {initialData.backupPathWarning && <MessageBox tone="warning">Los documentos de clientes quedarán en la nube de OneDrive.</MessageBox>}
        {initialData.dataPathWarning && <MessageBox tone="warning">Los datos de la aplicación están en OneDrive; SQLite puede bloquearse o corromperse.</MessageBox>}
        <div className="mt-3 flex flex-wrap gap-2">
          <SmallButton onClick={() => void saveDirectory()} disabled={busy}>Guardar carpeta</SmallButton>
        </div>
        {initialData.backups.length === 0 ? <EmptyState>No hay respaldos guardados.</EmptyState> : (
          <ul className="mt-3 divide-y divide-slate-200 rounded bg-white px-3">
            {initialData.backups.map((backup) => (
              <li key={backup.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <span>{formatDate(backup.createdAt)} · {formatBytes(backup.sizeBytes)}</span>
                <StatusBadge tone={backup.verified ? "positive" : "negative"}>{backup.verified ? "Íntegro" : "Revisar integridad"}</StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Migrar a la nube">
        <p>Copia cifrada a un almacenamiento compatible con S3 (p. ej. Cloudflare R2). Requiere decisión de IDC sobre proveedor y costos.</p>
        <StatusBadge tone="info">Próximamente</StatusBadge>
        <button disabled className="mt-2 cursor-not-allowed rounded border border-slate-300 px-3 py-2 text-sm text-slate-500">Migrar a la nube</button>
      </Panel>
      <p className="text-sm text-slate-700">Para restaurar se detiene el servidor y se usa <code>npm run storage:restaurar &lt;carpeta&gt;</code> (ver <code>docs/RESPALDOS.md</code>).</p>
    </div>
  );
}
