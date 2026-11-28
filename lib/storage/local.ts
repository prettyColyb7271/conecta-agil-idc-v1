import "server-only";

import crypto from "node:crypto";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { getLocalDataDir } from "@/lib/adapters/config";
import { getDatabase, getDatabasePath } from "@/lib/db/sqlite";
import { getIntegrationValue, setIntegrationSettings } from "@/lib/integrations/settings";

type DocumentRow = {
  storage_key: string;
  sha256: string;
  size_bytes: number;
  folio: string;
  requirement_code: string | null;
};

export type ManifestFile = { path: string; size: number; sha256: string };
export type BackupManifest = { format: 1; createdAt: string; files: ManifestFile[] };

export class StorageConfigurationError extends Error {}

export type StorageIssue = {
  folio: string;
  requirementCode: string;
  kind: "faltante" | "alterado" | "sin_registro" | "ilegible";
};

export type StorageOverview = {
  databaseBytes: number;
  documentBytes: number;
  freeBytes: number;
  fileCount: number;
  dataLocation: string;
  dataPathWarning: boolean;
  byFolio: Array<{ folio: string; fileCount: number; sizeBytes: number }>;
  backupDirectory: string;
  backupPathWarning: boolean;
  backups: Array<{ id: string; createdAt: string; sizeBytes: number; verified: boolean }>;
};

function dataDirectory(): string {
  return path.resolve(getLocalDataDir());
}

function projectDirectory(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd());
}

function within(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
}

function assertRealDirectory(directory: string): void {
  if (!fsSync.existsSync(directory)) return;
  const stats = fsSync.lstatSync(directory);
  if (!stats.isDirectory() || stats.isSymbolicLink()) throw new Error("Se encontró una carpeta enlazada o inválida en el almacenamiento local.");
}

function resolveFuturePath(candidate: string): string {
  let current = path.resolve(candidate);
  const remainder: string[] = [];
  while (true) {
    try {
      return path.join(fsSync.realpathSync(current), ...remainder);
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
      const parent = path.dirname(current);
      if (parent === current) throw new Error("No se pudo resolver la carpeta de respaldos.");
      remainder.unshift(path.basename(current));
      current = parent;
    }
  }
}

function validateBackupDirectory(candidate: string): string {
  if (!path.isAbsolute(candidate) || candidate.trim() !== candidate || candidate.length > 1000) {
    throw new StorageConfigurationError("La carpeta de respaldos debe ser una ruta absoluta válida.");
  }
  const resolved = resolveFuturePath(candidate);
  if (resolved === path.parse(resolved).root || within(dataDirectory(), resolved) || within(projectDirectory(), resolved)) {
    throw new StorageConfigurationError("El destino de respaldos debe estar fuera de la carpeta de datos y del proyecto.");
  }
  return resolved;
}

export function getBackupDirectory(): string {
  const configured = getIntegrationValue("storage_backup_directory");
  if (configured) return validateBackupDirectory(configured);
  const data = dataDirectory();
  return validateBackupDirectory(path.join(path.dirname(data), `${path.basename(data)}-respaldos`));
}

export function setBackupDirectory(directory: string, actorId: string): string {
  const resolved = validateBackupDirectory(directory);
  setIntegrationSettings({ storage_backup_directory: resolved }, actorId);
  return resolved;
}

function safeDocumentPath(storageKey: string): string {
  const root = path.resolve(dataDirectory(), "documents");
  assertRealDirectory(root);
  const normalizedKey = storageKey.replaceAll("\\", "/");
  const target = path.resolve(root, normalizedKey);
  if (target === root || !target.startsWith(`${root}${path.sep}`)) throw new Error("Se encontró una referencia de archivo inválida.");
  let current = root;
  for (const part of path.relative(root, target).split(path.sep).slice(0, -1)) {
    let stats: fsSync.Stats;
    try {
      current = path.join(current, part);
      stats = fsSync.lstatSync(current);
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") break;
      throw error;
    }
    if (stats.isSymbolicLink()) throw new Error("Se encontró una carpeta de documentos enlazada fuera del almacenamiento.");
  }
  return target;
}

async function hashFile(filePath: string): Promise<{ sha256: string; size: number }> {
  const hash = crypto.createHash("sha256");
  let size = 0;
  const stream = fsSync.createReadStream(filePath);
  for await (const chunk of stream) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    hash.update(data);
    size += data.length;
  }
  return { sha256: hash.digest("hex"), size };
}

async function collectPhysicalFiles(root: string): Promise<Array<{ absolutePath: string; relativePath: string; size: number }>> {
  const files: Array<{ absolutePath: string; relativePath: string; size: number }> = [];
  assertRealDirectory(root);
  if (!fsSync.existsSync(root)) return files;
  const pending = [root];
  while (pending.length) {
    const directory = pending.pop()!;
    const entries = await fs.readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) pending.push(fullPath);
      else if (entry.isFile()) {
        const stats = await fs.stat(fullPath);
        files.push({ absolutePath: fullPath, relativePath: path.relative(root, fullPath).replaceAll("\\", "/"), size: stats.size });
      }
    }
  }
  return files;
}

function documentRows(): DocumentRow[] {
  return getDatabase().prepare(`
    SELECT v.storage_key, v.sha256, v.size_bytes, e.folio, er.requirement_code
    FROM document_versions v
    JOIN documents d ON d.id = v.document_id
    JOIN expedientes e ON e.id = d.expediente_id
    LEFT JOIN expediente_requirements er ON er.id = d.requirement_id
    ORDER BY e.folio, er.requirement_code
  `).all() as DocumentRow[];
}

export async function inspectDocumentIntegrity(): Promise<{ checked: number; correct: number; issues: StorageIssue[] }> {
  const rows = documentRows();
  const root = path.join(dataDirectory(), "documents");
  const registeredKeys = new Set(rows.map((row) => row.storage_key.replaceAll("\\", "/")));
  const issues: StorageIssue[] = [];
  let correct = 0;
  for (const row of rows) {
    const target = safeDocumentPath(row.storage_key);
    let stats: fsSync.Stats;
    try {
      stats = await fs.lstat(target);
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
        issues.push({ folio: row.folio, requirementCode: row.requirement_code ?? "Sin código", kind: "faltante" });
        continue;
      }
      throw error;
    }
    if (!stats.isFile() || stats.isSymbolicLink()) {
      issues.push({ folio: row.folio, requirementCode: row.requirement_code ?? "Sin código", kind: "ilegible" });
      continue;
    }
    try {
      const actual = await hashFile(target);
      if (actual.sha256 !== row.sha256 || actual.size !== Number(row.size_bytes)) {
        issues.push({ folio: row.folio, requirementCode: row.requirement_code ?? "Sin código", kind: "alterado" });
      } else {
        correct += 1;
      }
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
        issues.push({ folio: row.folio, requirementCode: row.requirement_code ?? "Sin código", kind: "faltante" });
      } else {
        issues.push({ folio: row.folio, requirementCode: row.requirement_code ?? "Sin código", kind: "ilegible" });
      }
    }
  }
  for (const entry of await collectPhysicalFiles(root)) {
    const key = entry.relativePath.replaceAll("\\", "/");
    if (!registeredKeys.has(key)) issues.push({ folio: "Sin expediente", requirementCode: "Sin registro", kind: "sin_registro" });
  }
  return { checked: rows.length, correct, issues };
}

function sizeOfDatabase(): number {
  return ["", "-wal", "-shm"].reduce((total, suffix) => {
    const file = `${getDatabasePath()}${suffix}`;
    return fsSync.existsSync(file) ? total + fsSync.statSync(file).size : total;
  }, 0);
}

function isValidManifest(value: unknown): value is BackupManifest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const manifest = value as Partial<BackupManifest>;
  if (manifest.format !== 1 || typeof manifest.createdAt !== "string" || !Array.isArray(manifest.files) ||
      !manifest.files.every((file) => file && typeof file.path === "string" && Number.isSafeInteger(file.size) &&
        typeof file.sha256 === "string" && /^[0-9a-f]{64}$/.test(file.sha256))) return false;
  const paths = manifest.files.map((file) => file.path);
  return new Set(paths).size === paths.length;
}

function safeManifestPath(root: string, relative: string): string {
  if (path.isAbsolute(relative) || relative.split(/[\\/]/).some((part) => part === ".." || part === "")) {
    throw new Error("La ruta del manifiesto de respaldo no es válida.");
  }
  const resolvedRoot = path.resolve(root);
  const target = path.resolve(resolvedRoot, relative);
  if (!target.startsWith(`${resolvedRoot}${path.sep}`)) throw new Error("La ruta del manifiesto de respaldo no es válida.");
  return target;
}

async function verifyBackup(directory: string): Promise<{ manifest: BackupManifest; sizeBytes: number; verified: boolean } | null> {
  try {
    assertRealDirectory(directory);
    const manifestPath = path.join(directory, "manifest.json");
    const manifestStats = await fs.lstat(manifestPath);
    if (!manifestStats.isFile() || manifestStats.isSymbolicLink()) return null;
    const parsed: unknown = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    if (!isValidManifest(parsed)) return null;
    const actualFiles = await collectPhysicalFiles(directory);
    const listedPaths = new Set(parsed.files.map((file) => file.path));
    const actualPaths = new Set(actualFiles
      .map((file) => file.relativePath.replaceAll("\\", "/"))
      .filter((file) => file !== "manifest.json"));
    if (listedPaths.size !== actualPaths.size || [...listedPaths].some((file) => !actualPaths.has(file))) {
      return { manifest: parsed, sizeBytes: 0, verified: false };
    }
    let sizeBytes = 0;
    for (const file of parsed.files) {
      const target = safeManifestPath(directory, file.path);
      const stats = await fs.lstat(target);
      if (!stats.isFile() || stats.isSymbolicLink()) return { manifest: parsed, sizeBytes, verified: false };
      const actual = await hashFile(target);
      sizeBytes += actual.size;
      if (actual.size !== file.size || actual.sha256 !== file.sha256) return { manifest: parsed, sizeBytes, verified: false };
    }
    return { manifest: parsed, sizeBytes, verified: true };
  } catch (error) {
    if (error && typeof error === "object" && "code" in error &&
        ["ENOENT", "ENOTDIR", "ELOOP", "EACCES"].includes(String(error.code))) return null;
    throw error;
  }
}

async function backupDirectories(directory: string): Promise<Array<{ name: string; path: string; modifiedAt: number }>> {
  const resolved = validateBackupDirectory(directory);
  if (!fsSync.existsSync(/*turbopackIgnore: true*/ resolved)) return [];
  const entries = await fs.readdir(/*turbopackIgnore: true*/ resolved, { withFileTypes: true });
  const directories: Array<{ name: string; path: string; modifiedAt: number }> = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith("respaldo-")) continue;
    const backupPath = path.join(/*turbopackIgnore: true*/ resolved, entry.name);
    const stats = await fs.stat(/*turbopackIgnore: true*/ backupPath);
    directories.push({ name: entry.name, path: backupPath, modifiedAt: stats.mtimeMs });
  }
  return directories.sort((left, right) => right.modifiedAt - left.modifiedAt || right.name.localeCompare(left.name));
}

async function collectBackups(directory: string, limit = Number.POSITIVE_INFINITY): Promise<StorageOverview["backups"]> {
  const directories = (await backupDirectories(directory)).slice(0, limit);
  const backups: StorageOverview["backups"] = [];
  for (const item of directories) {
    const backupPath = item.path;
    const details = await verifyBackup(backupPath);
    if (details) {
      backups.push({
        id: item.name,
        createdAt: details.manifest.createdAt,
        sizeBytes: details.sizeBytes,
        verified: details.verified,
      });
    } else {
      backups.push({ id: item.name, createdAt: new Date(item.modifiedAt).toISOString(), sizeBytes: 0, verified: false });
    }
  }
  return backups.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export async function listBackups(directory = getBackupDirectory()): Promise<StorageOverview["backups"]> {
  return collectBackups(directory, 7);
}

export async function loadVerifiedBackup(directory: string): Promise<BackupManifest> {
  const resolved = path.resolve(directory);
  const details = await verifyBackup(resolved);
  if (!details?.verified) throw new Error("El respaldo no existe o su manifiesto no pasó la verificación.");
  if (!details.manifest.files.some((file) => file.path === "conecta-agil.sqlite")) {
    throw new Error("El respaldo verificado no contiene la base de datos.");
  }
  for (const file of details.manifest.files) safeManifestPath(resolved, file.path);
  return details.manifest;
}

export async function getStorageOverview(): Promise<StorageOverview> {
  const data = dataDirectory();
  const docs = path.join(data, "documents");
  const physicalFiles = await collectPhysicalFiles(docs);
  const rows = documentRows();
  const byFolioMap = new Map<string, { fileCount: number; sizeBytes: number }>();
  for (const row of rows) {
    const current = byFolioMap.get(row.folio) ?? { fileCount: 0, sizeBytes: 0 };
    current.fileCount += 1;
    current.sizeBytes += Number(row.size_bytes);
    byFolioMap.set(row.folio, current);
  }
  const backupDirectory = getBackupDirectory();
  const backups = await listBackups(backupDirectory);
  const stats = fsSync.statfsSync(data);
  const totalBytes = Number(stats.bavail) * Number(stats.bsize);
  return {
    databaseBytes: sizeOfDatabase(),
    documentBytes: physicalFiles.reduce((total, file) => total + file.size, 0),
    freeBytes: Number.isFinite(totalBytes) ? totalBytes : 0,
    fileCount: physicalFiles.length,
    dataLocation: data.toLowerCase().includes("onedrive")
      ? "La ubicación requiere revisión; los datos están en OneDrive."
      : "Carpeta local fuera de OneDrive",
    dataPathWarning: data.toLowerCase().includes("onedrive"),
    byFolio: [...byFolioMap.entries()].map(([folio, value]) => ({ folio, ...value })).sort((a, b) => a.folio.localeCompare(b.folio)),
    backupDirectory,
    backupPathWarning: backupDirectory.toLowerCase().includes("onedrive"),
    backups,
  };
}

function assertSafeBackupDestination(directory: string): string {
  const resolved = validateBackupDirectory(directory);
  fsSync.mkdirSync(resolved, { recursive: true });
  const stats = fsSync.lstatSync(resolved);
  if (!stats.isDirectory() || stats.isSymbolicLink()) throw new Error("El destino de respaldos no es una carpeta local válida.");
  return resolved;
}

function validateDatabaseSnapshot(databasePath: string): void {
  if (!fsSync.existsSync(databasePath)) throw new Error("No se generó el archivo de la base de datos.");
}

export async function createBackup(): Promise<{ id: string; createdAt: string; sizeBytes: number; verified: boolean }> {
  const backupRoot = assertSafeBackupDestination(getBackupDirectory());
  const createdAt = new Date().toISOString();
  const id = `respaldo-${createdAt.replaceAll(/[^0-9TZ.-]/g, "-")}-${crypto.randomUUID().slice(0, 8)}`;
  const destination = path.join(backupRoot, id);
  await fs.mkdir(destination, { recursive: false });
  try {
    const databasePath = path.join(destination, "conecta-agil.sqlite");
    const database = getDatabase();
    const checkpoint = database.prepare("PRAGMA wal_checkpoint(FULL)").get() as { busy?: number } | undefined;
    if (checkpoint && Number(checkpoint.busy) !== 0) throw new Error("La base de datos está ocupada; inténtalo de nuevo.");
    database.exec(`VACUUM INTO '${databasePath.replaceAll("'", "''")}'`);
    validateDatabaseSnapshot(databasePath);
    const files: ManifestFile[] = [];
    const databaseHash = await hashFile(databasePath);
    files.push({ path: "conecta-agil.sqlite", size: databaseHash.size, sha256: databaseHash.sha256 });

    const documentRoot = path.join(dataDirectory(), "documents");
    const sourceFiles = await collectPhysicalFiles(documentRoot);
    for (const source of sourceFiles) {
      const relative = `documents/${source.relativePath}`;
      const target = safeManifestPath(destination, relative);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(source.absolutePath, target, fsSync.constants.COPYFILE_EXCL);
      const hash = await hashFile(target);
      files.push({ path: relative, size: hash.size, sha256: hash.sha256 });
    }

    const manifest: BackupManifest = { format: 1, createdAt, files };
    const manifestPath = path.join(destination, "manifest.json");
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), { flag: "wx" });
    const details = await verifyBackup(destination);
    if (!details?.verified) throw new Error("La verificación del respaldo falló.");
    await pruneBackups(backupRoot);
    return { id, createdAt, sizeBytes: details.sizeBytes, verified: details.verified };
  } catch (error) {
    await fs.rm(destination, { recursive: true, force: true });
    throw error;
  }
}

async function pruneBackups(directory: string): Promise<void> {
  const backups = await backupDirectories(directory);
  for (const backup of backups.slice(7)) {
    const target = path.resolve(directory, backup.name);
    if (path.dirname(target) !== path.resolve(directory) || !path.basename(target).startsWith("respaldo-")) {
      throw new Error("No se pudo validar la ruta de retención de respaldos.");
    }
    await fs.rm(target, { recursive: true, force: false });
  }
}

export async function getStorageAlertState(): Promise<{ latestBackupAt: string | null; backupStale: boolean; integrityErrors: number }> {
  const backups = await listBackups();
  const latest = backups[0];
  const latestBackupAt = latest?.createdAt ?? null;
  const age = latestBackupAt ? Date.now() - Date.parse(latestBackupAt) : Number.POSITIVE_INFINITY;
  const lastIntegrity = getDatabase().prepare(`
    SELECT metadata_json FROM audit_events
    WHERE event_type = 'almacenamiento_integridad_revisada'
    ORDER BY created_at DESC LIMIT 1
  `).get() as { metadata_json: string } | undefined;
  let integrityErrors = 0;
  if (lastIntegrity) {
    const metadata = JSON.parse(lastIntegrity.metadata_json) as { errors?: unknown };
    if (typeof metadata.errors === "number" && Number.isSafeInteger(metadata.errors) && metadata.errors >= 0) {
      integrityErrors = metadata.errors;
    }
  }
  return {
    latestBackupAt,
    backupStale: !latest?.verified || !Number.isFinite(age) || age > 24 * 60 * 60 * 1000,
    integrityErrors,
  };
}
