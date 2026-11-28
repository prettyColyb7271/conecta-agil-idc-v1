import crypto from "node:crypto";
import fs from "node:fs/promises";
import fsSync from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { loadVerifiedBackup } from "@/lib/storage/local";

function isWithin(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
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
      if (parent === current) throw new Error("No se pudo resolver LOCAL_DATA_DIR.");
      remainder.unshift(path.basename(current));
      current = parent;
    }
  }
}

function assertSafeTarget(target: string): string {
  const home = fsSync.realpathSync(os.homedir());
  const resolved = resolveFuturePath(target);
  if (!path.isAbsolute(target) || resolved === path.parse(resolved).root ||
      resolved.toLowerCase().includes("onedrive") || isWithin(resolved, home) ||
      isWithin(fsSync.realpathSync(process.cwd()), resolved)) {
    throw new Error("LOCAL_DATA_DIR no es una carpeta de datos local segura para restaurar.");
  }
  return resolved;
}

async function assertServerStopped(port: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("No se pudo confirmar que el servidor esté detenido."));
    }, 1500);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.destroy();
      reject(new Error(`Detén el servidor del puerto ${port} antes de restaurar.`));
    });
    socket.once("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (error.code === "ECONNREFUSED" || error.code === "EHOSTUNREACH") resolve();
      else reject(new Error("No se pudo comprobar el estado del servidor."));
    });
  });
}

function manifestPath(root: string, relative: string): string {
  if (path.isAbsolute(relative) || relative.split(/[\\/]/).some((part) => !part || part === "." || part === "..")) {
    throw new Error("El manifiesto contiene una ruta no permitida.");
  }
  const target = path.resolve(root, relative);
  if (!target.startsWith(`${path.resolve(root)}${path.sep}`)) throw new Error("El manifiesto contiene una ruta no permitida.");
  return target;
}

async function digest(file: string): Promise<{ sha256: string; size: number }> {
  const hash = crypto.createHash("sha256");
  let size = 0;
  for await (const chunk of fsSync.createReadStream(file)) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    hash.update(buffer);
    size += buffer.length;
  }
  return { sha256: hash.digest("hex"), size };
}

async function main(): Promise<void> {
  const backupPath = process.argv[2];
  const configuredDataDir = process.env.LOCAL_DATA_DIR?.trim();
  if (!backupPath || !configuredDataDir || !path.isAbsolute(configuredDataDir)) {
    throw new Error("Uso: npm run storage:restaurar -- <carpeta-respaldo> con LOCAL_DATA_DIR absoluto.");
  }
  const target = assertSafeTarget(configuredDataDir);
  const port = Number.parseInt(process.env.PORT ?? "3140", 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("El puerto configurado no es válido.");
  await assertServerStopped(port);

  const backup = path.resolve(backupPath);
  if (!path.isAbsolute(backupPath) || isWithin(target, backup) || isWithin(backup, target)) {
    throw new Error("El respaldo debe estar fuera de la carpeta de datos que se restaurará.");
  }
  const manifest = await loadVerifiedBackup(backup);
  const stage = path.join(path.dirname(target), `.${path.basename(target)}-restore-${crypto.randomUUID()}`);
  const previous = path.join(path.dirname(target), `${path.basename(target)}-antes-restauracion-${new Date().toISOString().replaceAll(/[^0-9TZ.-]/g, "-")}`);
  let previousMoved = false;
  await fs.mkdir(stage, { recursive: false });
  try {
    for (const entry of manifest.files) {
      const source = manifestPath(backup, entry.path);
      const destination = manifestPath(stage, entry.path);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.copyFile(source, destination, fsSync.constants.COPYFILE_EXCL);
      const copied = await digest(destination);
      if (copied.size !== entry.size || copied.sha256 !== entry.sha256) {
        throw new Error("La copia restaurada no coincide con el manifiesto.");
      }
    }

    if (fsSync.existsSync(target)) {
      const stats = await fs.lstat(target);
      if (!stats.isDirectory() || stats.isSymbolicLink()) throw new Error("LOCAL_DATA_DIR debe ser una carpeta real.");
      await fs.rename(target, previous);
      previousMoved = true;
    }
    try {
      await fs.rename(stage, target);
    } catch (error) {
      if (previousMoved) await fs.rename(previous, target);
      throw error;
    }
    const databaseEntry = manifest.files.find((entry) => entry.path === "conecta-agil.sqlite");
    if (!databaseEntry) throw new Error("El respaldo no contiene la base de datos.");
    console.log(`Restauración verificada. Base SHA-256: ${databaseEntry.sha256}.`);
    if (previousMoved) console.log(`Los datos anteriores se conservaron en: ${previous}`);
  } catch (error) {
    await fs.rm(stage, { recursive: true, force: true });
    throw error;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "No se pudo restaurar el respaldo.");
  process.exitCode = 1;
});
