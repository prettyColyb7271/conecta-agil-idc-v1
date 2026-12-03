import { NextResponse } from "next/server";
import { MUST_CHANGE_COOKIE, ROLE_COOKIE, SESSION_COOKIE } from "@/lib/auth";

export async function GET(request: Request) {
  const candidate = new URL(request.url).searchParams.get("next") || "/";
  const next = candidate.startsWith("/") && !candidate.startsWith("//") && !candidate.startsWith("/\\") ? candidate : "/";
  // Redirección relativa: el navegador vuelve a la misma dirección por la que entró
  // (localhost o la dirección pública del túnel), nunca al host interno del servidor.
  const response = new NextResponse(null, { status: 307, headers: { Location: next } });
  response.cookies.delete(SESSION_COOKIE);
  response.cookies.delete(ROLE_COOKIE);
  response.cookies.delete(MUST_CHANGE_COOKIE);
  return response;
}
