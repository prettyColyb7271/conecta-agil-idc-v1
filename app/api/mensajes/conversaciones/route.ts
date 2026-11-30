import { getAppMode } from "@/lib/adapters/config";
import { getCurrentUser, passwordChangeRequired } from "@/lib/auth";
import { listarConversaciones } from "@/lib/data/mensajes";

export async function GET(request: Request) {
  if (getAppMode() !== "local") return Response.json({ error: "El chat local no está activo en modo demo." }, { status: 404 });
  const user = await getCurrentUser();
  const passwordResponse = passwordChangeRequired(user);
  if (passwordResponse) return passwordResponse;
  if (!user || user.role !== "coordinador_idc") return Response.json({ error: "No autorizado." }, { status: 403 });

  const params = new URL(request.url).searchParams;
  const filtro = params.get("filtro");
  if (filtro !== "mios" && filtro !== "todos") {
    return Response.json({ error: "El filtro de conversaciones no es válido." }, { status: 400 });
  }
  const q = params.get("q") ?? "";
  if (q.length > 100) return Response.json({ error: "La búsqueda es demasiado larga." }, { status: 400 });

  try {
    return Response.json({ conversaciones: listarConversaciones(user, filtro, q) });
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") return Response.json({ error: "No autorizado." }, { status: 403 });
    console.error("Error al consultar las conversaciones de mensajes.");
    return Response.json({ error: "No fue posible consultar las conversaciones." }, { status: 500 });
  }
}
