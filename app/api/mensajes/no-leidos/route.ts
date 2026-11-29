import { getCurrentUser, passwordChangeRequired } from "@/lib/auth";
import { contarNoLeidos } from "@/lib/data/mensajes";

export async function GET() {
  const user = await getCurrentUser();
  const passwordResponse = passwordChangeRequired(user);
  if (passwordResponse) return passwordResponse;
  if (!user || (user.role !== "cliente" && user.role !== "coordinador_idc")) {
    return Response.json({ error: "No autorizado." }, { status: 403 });
  }
  try {
    return Response.json({ expedientes: contarNoLeidos(user) });
  } catch {
    console.error("Error al consultar el contador de mensajes.");
    return Response.json({ error: "No fue posible consultar los mensajes no leídos." }, { status: 500 });
  }
}
