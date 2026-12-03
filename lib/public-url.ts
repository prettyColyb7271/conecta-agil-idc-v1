// Detrás de un túnel (Tailscale Funnel, Cloudflare), request.url de un route handler
// trae el host interno (localhost:3140). Los enlaces y redirecciones que ve el usuario
// deben usar la dirección pública configurada en PUBLIC_BASE_URL.
export function publicUrl(path: string, request: Request): URL {
  const configured = process.env.PUBLIC_BASE_URL?.trim();
  if (configured) {
    try {
      const base = new URL(configured);
      if (base.protocol === "http:" || base.protocol === "https:") return new URL(path, base.origin);
    } catch {
      // PUBLIC_BASE_URL inválida: se usa la dirección de la solicitud.
    }
  }
  return new URL(path, request.url);
}
