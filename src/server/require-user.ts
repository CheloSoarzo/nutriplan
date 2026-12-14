// Protección de pantallas: sin sesión válida, a /entrar; con cuenta no habilitada, a /cuenta; sin onboarding
// completo, a la etapa que falta (perfil, consentimientos o personalidad). Todo se verifica en el servidor.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser } from "./auth";
import { getAccess } from "./access";
import { getOnboarding } from "./onboarding";

export async function requireUserPage(opts: { onboarding?: boolean } = {}) {
  const user = await currentUser(await headers());
  if (!user) redirect("/entrar");
  const access = await getAccess(user);
  if (!access.allowed) redirect("/cuenta");
  void import("./events").then((m) => m.recordActiveDay(user.id));
  if (opts.onboarding) {
    const ob = await getOnboarding(user.id);
    if (ob.next) redirect(ob.next);
  }
  return user;
}

/** Personalidad: solo después del perfil y los consentimientos (evita saltarse la anamnesis). */
export async function requireProfilePage() {
  const user = await requireUserPage();
  const ob = await getOnboarding(user.id);
  if (ob.next && ob.status !== "pendiente_personalidad") redirect(ob.next);
  return user;
}
