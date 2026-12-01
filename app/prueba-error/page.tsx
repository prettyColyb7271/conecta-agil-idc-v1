import { notFound } from "next/navigation";
import { connection } from "next/server";

export const instant = false;

export default async function PruebaError() {
  await connection();
  // Solo la suite E2E activa la variable; sin ella la ruta es un 404 más.
  if (process.env.E2E_PROBAR_ERRORES === "1") throw new Error("Detalle interno ficticio que no debe mostrarse");
  notFound();
}
