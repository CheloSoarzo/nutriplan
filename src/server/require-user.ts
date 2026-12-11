// Protección de pantallas: sin sesión válida, a /entrar; con cuenta no habilitada, a /cuenta.
// La verificación es en el servidor, no en el teléfono.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser } from "./auth";
import { getAccess } from "./access";

export async function requireUserPage() {
  const user = await currentUser(await headers());
  if (!user) redirect("/entrar");
  const access = await getAccess(user);
  if (!access.allowed) redirect("/cuenta");
  return user;
}
