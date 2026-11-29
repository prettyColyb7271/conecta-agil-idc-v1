import { assertSameOrigin, auditEvent, getCurrentUser, passwordChangeRequired } from "@/lib/auth";
import { ValidationError } from "@/lib/data/expedientes";
import { createMensaje, listMensajes, listarMensajesLeidos, marcarLeidos, MensajeRateLimitError } from "@/lib/data/mensajes";
import { readJson, RequestInputError } from "@/lib/http";
import { getAppMode } from "@/lib/adapters/config";

type Params = { params: Promise<{ id: string }> };

function errorResponse(error: unknown): Response {
  if (error instanceof Response) return error;
  if (error instanceof Error && error.message === "FORBIDDEN") return Response.json({ error: "No autorizado." }, { status: 403 });
  if (error instanceof Error && error.message === "NOT_FOUND") return Response.json({ error: "Expediente no encontrado." }, { status: 404 });
  if (error instanceof MensajeRateLimitError) return Response.json({ error: error.message }, { status: 429 });
  if (error instanceof RequestInputError || error instanceof ValidationError) return Response.json({ error: error.message }, { status: error instanceof RequestInputError ? error.status : 400 });
  console.error("Error al procesar una solicitud de mensajes.");
  return Response.json({ error: "No fue posible procesar los mensajes." }, { status: 500 });
}

export async function GET(request: Request, { params }: Params) {
  if (getAppMode() !== "local") return Response.json({ error: "El chat local no está activo en modo demo." }, { status: 404 });
  try {
    const user = await getCurrentUser();
    const passwordResponse = passwordChangeRequired(user);
    if (passwordResponse) return passwordResponse;
    if (!user || user.role === "admin_seguridad") return Response.json({ error: "No autorizado." }, { status: 403 });
    const { id } = await params;
    const desde = new URL(request.url).searchParams.get("desde") ?? undefined;
    const mensajes = listMensajes(user, id, desde);
    if (desde === undefined) auditEvent({ actorId: user.id, actorRole: user.role, eventType: "consulta_mensajes", entityType: "expediente", entityId: id, expedienteId: id });
    return Response.json({ mensajes, leidos: listarMensajesLeidos(user, id) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  if (getAppMode() !== "local") return Response.json({ error: "El chat local no está activo en modo demo." }, { status: 404 });
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    const passwordResponse = passwordChangeRequired(user);
    if (passwordResponse) return passwordResponse;
    if (!user || user.role === "admin_seguridad") return Response.json({ error: "No autorizado." }, { status: 403 });
    const { id } = await params;
    const body = await readJson<{ cuerpo?: unknown }>(request);
    const origin = request.headers.get("origin");
    if (!origin) return Response.json({ error: "Solicitud no autorizada." }, { status: 403 });
    return Response.json({ mensaje: await createMensaje(user, id, body?.cuerpo, origin) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  if (getAppMode() !== "local") return Response.json({ error: "El chat local no está activo en modo demo." }, { status: 404 });
  try {
    assertSameOrigin(request);
    const user = await getCurrentUser();
    const passwordResponse = passwordChangeRequired(user);
    if (passwordResponse) return passwordResponse;
    if (!user || user.role === "admin_seguridad") return Response.json({ error: "No autorizado." }, { status: 403 });
    const { id } = await params;
    const body = await readJson<{ action?: unknown }>(request);
    if (body?.action !== "leer") return Response.json({ error: "Operación no válida." }, { status: 400 });
    marcarLeidos(user, id);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
