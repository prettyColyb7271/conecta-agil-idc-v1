import { NextResponse } from "next/server";
import { assertSameOrigin, auditEvent } from "@/lib/auth";
import { authorizeLocalIntegrationAdmin } from "@/lib/admin/local-integration-auth";
import { readJson, RequestInputError } from "@/lib/http";
import { createBackup, getStorageOverview, inspectDocumentIntegrity, setBackupDirectory, StorageConfigurationError } from "@/lib/storage/local";

type StorageAction = {
  action?: string;
  directory?: unknown;
  oneAuthCode?: unknown;
  mfaCode?: unknown;
};

export async function GET() {
  try {
    const authorization = await authorizeLocalIntegrationAdmin({ requireRecentMfa: false });
    if (authorization.response) return authorization.response;
    return NextResponse.json({ ...await getStorageOverview(), cloudMigration: "Próximamente" });
  } catch {
    console.error("No fue posible consultar el almacenamiento local.");
    return NextResponse.json({ error: "No fue posible consultar el almacenamiento local." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const initialAuthorization = await authorizeLocalIntegrationAdmin({ requireRecentMfa: false });
    if (initialAuthorization.response) return initialAuthorization.response;
    const body = await readJson<StorageAction>(request);
    const authorization = await authorizeLocalIntegrationAdmin({
      requireRecentMfa: true,
      code: body.oneAuthCode ?? body.mfaCode,
    });
    if (authorization.response) return authorization.response;
    const actor = authorization.user!;

    if (body.action === "backup_directory") {
      if (typeof body.directory !== "string" || body.directory.length > 1000) {
        throw new RequestInputError("Escribe una ruta absoluta válida para los respaldos.");
      }
      const directory = setBackupDirectory(body.directory, actor.id);
      auditEvent({
        actorId: actor.id,
        actorRole: actor.role,
        eventType: "almacenamiento_destino_respaldo_actualizado",
        entityType: "storage_setting",
        entityId: "storage_backup_directory",
        metadata: { field: "storage_backup_directory" },
      });
      return NextResponse.json({ directory });
    }

    if (body.action === "integrity") {
      const result = await inspectDocumentIntegrity();
      auditEvent({
        actorId: actor.id,
        actorRole: actor.role,
        eventType: "almacenamiento_integridad_revisada",
        entityType: "storage",
        metadata: { checked: result.checked, correct: result.correct, errors: result.issues.length },
      });
      return NextResponse.json(result);
    }

    if (body.action === "backup") {
      const result = await createBackup();
      auditEvent({
        actorId: actor.id,
        actorRole: actor.role,
        eventType: "almacenamiento_respaldo_creado",
        entityType: "storage_backup",
        entityId: result.id,
        metadata: { sizeBytes: result.sizeBytes, verified: result.verified },
      });
      return NextResponse.json(result);
    }

    return NextResponse.json({ error: "La acción de almacenamiento no es válida." }, { status: 400 });
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof RequestInputError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Falló una operación administrativa de almacenamiento.");
    if (error instanceof StorageConfigurationError) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: "No fue posible completar la operación de almacenamiento." }, { status: 500 });
  }
}
