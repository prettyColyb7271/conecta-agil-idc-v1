import { NextResponse } from "next/server";

function noEncontrada() {
  return NextResponse.json({ error: "No encontrado." }, { status: 404 });
}

export const GET = noEncontrada;
export const POST = noEncontrada;
export const PUT = noEncontrada;
export const PATCH = noEncontrada;
export const DELETE = noEncontrada;
