import { NextResponse } from "next/server";
import { getAppMode } from "@/lib/adapters/config";
import { assertSameOrigin, auditEvent, getCurrentUser, passwordChangeRequired } from "@/lib/auth";
import { verifyRecentMfa } from "@/lib/admin/recent-mfa";
import { getDatabase } from "@/lib/db/sqlite";
import { readJson, RequestInputError } from "@/lib/http";
import { validarPlazos } from "@/lib/plazos";

type PlazoInput = { gate_code: string; dias_habiles: number; motivo?: string };
type PlazosBody = {
  action?: string;
  plazos?: PlazoInput[];
  fecha?: string;
  motivo?: string;
  oneAuthCode?: string;
  mfaCode?: string;
};

const CODES = ["G0", "G1", "G2", "G3", "G4", "G5", "G6", "G7"] as const;

function authorization() {
  return getCurrentUser();
}

export async function GET() {
  if (getAppMode() !== "local") {
    return NextResponse.json({ error: "La configuración local no está disponible en modo demo." }, { status: 404 });
  }
  const user = await authorization();
  const passwordResponse = passwordChangeRequired(user);
  if (passwordResponse) return passwordResponse;
  if (!user || user.role !== "admin_seguridad") return NextResponse.json({ error: "No autorizado." }, { status: 403 });
  const database = getDatabase();
  const plazos = CODES.map((code) => {
    const row = database.prepare("SELECT gate_code, dias_habiles, updated_at FROM gate_plazos WHERE gate_code = ?").get(code) as
      { gate_code: string; dias_habiles: number; updated_at: string | null } | undefined;
    return row ?? { gate_code: code, dias_habiles: 0, updated_at: null };
  });
  const inhabiles = database.prepare(
    "SELECT fecha, motivo FROM dias_inhabiles ORDER BY fecha",
  ).all() as Array<{ fecha: string; motivo: string | null }>;
  return NextResponse.json({ plazos, inhabiles });
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    if (getAppMode() !== "local") {
      return NextResponse.json({ error: "La configuración local no está disponible en modo demo." }, { status: 404 });
    }
    const user = await authorization();
    const passwordResponse = passwordChangeRequired(user);
    if (passwordResponse) return passwordResponse;
    if (!user || user.role !== "admin_seguridad") return NextResponse.json({ error: "No autorizado." }, { status: 403 });
    const body = await readJson<PlazosBody>(request);
    const mfa = verifyRecentMfa(user.id, user.sessionId, body.oneAuthCode ?? body.mfaCode);
    if (mfa === "required") return NextResponse.json({ error: "Confirma la operación con OneAuth.", mfaRequired: true }, { status: 428 });
    if (mfa === "invalid") return NextResponse.json({ error: "El código de OneAuth no es válido o ya se utilizó." }, { status: 401 });

    const database = getDatabase();
    if (body.action === "plazos" || body.action === undefined) {
      if (!Array.isArray(body.plazos) || body.plazos.length !== 8) throw new RequestInputError("Debes incluir los 8 Gates.");
      const validacion = validarPlazos(body.plazos);
      if (!validacion.ok) throw new RequestInputError(validacion.error);
      const seen = new Set<string>();
      let total = 0;
      const normalized: Array<{ gate_code: string; dias_habiles: number; motivo: string }> = [];
      for (const item of body.plazos) {
        if (!CODES.includes(item.gate_code as typeof CODES[number]) || seen.has(item.gate_code)) {
          throw new RequestInputError("Los 8 Gates deben estar presentes una sola vez.");
        }
        seen.add(item.gate_code);
        if (!Number.isInteger(item.dias_habiles) || item.dias_habiles < 1 || item.dias_habiles > 20) {
          throw new RequestInputError("Cada plazo debe ser un entero de 1 a 20 días hábiles.");
        }
        total += item.dias_habiles;
        normalized.push({ gate_code: item.gate_code, dias_habiles: item.dias_habiles, motivo: typeof item.motivo === "string" ? item.motivo.trim().slice(0, 500) : "" });
      }
      if (total > 22) throw new RequestInputError("El total supera 22 días hábiles.");
      const antes: Record<string, number> = {};
      for (const code of CODES) {
        const row = database.prepare("SELECT dias_habiles FROM gate_plazos WHERE gate_code = ?").get(code) as { dias_habiles: number } | undefined;
        antes[code] = row?.dias_habiles ?? 0;
      }
      const now = new Date().toISOString();
      const update = database.prepare("UPDATE gate_plazos SET dias_habiles = ?, updated_by = ?, updated_at = ? WHERE gate_code = ?");
      database.exec("BEGIN");
      try {
        for (const item of normalized) update.run(item.dias_habiles, user.id, now, item.gate_code);
        database.exec("COMMIT");
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
      const despues = Object.fromEntries(normalized.map((item) => [item.gate_code, item.dias_habiles]));
      auditEvent({
        actorId: user.id,
        actorRole: user.role,
        eventType: "plazos_gates_actualizados",
        entityType: "gate_plazos",
        entityId: "G0-G7",
        metadata: {
          antes,
          despues,
          motivo: Object.fromEntries(normalized.filter((item) => item.motivo).map((item) => [item.gate_code, item.motivo])),
        },
      });
      return NextResponse.json({ plazos: normalized.map(({ gate_code, dias_habiles }) => ({ gate_code, dias_habiles })), total });
    }

    if (body.action === "agregar_inhabil" || body.action === "quitar_inhabil") {
      if (typeof body.fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(body.fecha)) {
        throw new RequestInputError("La fecha debe tener formato YYYY-MM-DD.");
      }
      if (body.action === "agregar_inhabil") {
        if (typeof body.motivo !== "string" || !body.motivo.trim()) throw new RequestInputError("Indica el motivo del día inhábil.");
        const now = new Date().toISOString();
        database.prepare("INSERT INTO dias_inhabiles (fecha, motivo, updated_by, updated_at) VALUES (?, ?, ?, ?)")
          .run(body.fecha, body.motivo.trim().slice(0, 500), user.id, now);
        auditEvent({ actorId: user.id, actorRole: user.role, eventType: "dias_inhabiles_actualizados", entityType: "dias_inhabiles", entityId: body.fecha, metadata: { accion: "agregar", fecha: body.fecha, motivo: body.motivo.trim() } });
        return NextResponse.json({ ok: true });
      }
      const row = database.prepare("SELECT fecha, motivo FROM dias_inhabiles WHERE fecha = ?").get(body.fecha) as { fecha: string; motivo: string | null } | undefined;
      if (row) database.prepare("DELETE FROM dias_inhabiles WHERE fecha = ?").run(body.fecha);
      auditEvent({ actorId: user.id, actorRole: user.role, eventType: "dias_inhabiles_actualizados", entityType: "dias_inhabiles", entityId: body.fecha, metadata: { accion: "quitar", fecha: body.fecha, motivo: row?.motivo ?? null } });
      return NextResponse.json({ ok: true });
    }
    throw new RequestInputError("La acción no es válida.");
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof RequestInputError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Falló la configuración de plazos.");
    return NextResponse.json({ error: "No fue posible actualizar los plazos." }, { status: 500 });
  }
}
