// Protección de pantallas: sin sesión válida, a /entrar. La verificación es en el servidor, no en el teléfono.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser } from "./auth";

export async function requireUserPage() {
  const user = await currentUser(await headers());
  if (!user) redirect("/entrar");
  return user;
}
