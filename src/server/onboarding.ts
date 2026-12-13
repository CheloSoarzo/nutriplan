// Estado del onboarding validado en el servidor (P0-3, SEG-09). La redirección de Google no es la única
// protección: toda pantalla privada que necesita el perfil nutricional pasa por aquí.
import { sanitizeBody } from "@/core/targets";
import { todayIso } from "@/mocks/plan";
import { getConsents, type Consents } from "./consent";
import { getState, type UserState } from "./user-state";

/** Versión del flujo de onboarding. Si sube, quienes lo completaron con una versión anterior revisan lo nuevo. */
export const ONBOARDING_VERSION = 2;

export type OnboardingStatus =
  | "pendiente" // sin perfil
  | "requiere_actualizacion" // perfil que ya no pasa la validación o consentimiento con texto antiguo
  | "pendiente_consentimiento"
  | "pendiente_personalidad"
  | "completo";

export type Onboarding = { status: OnboardingStatus; next: string | null };

/** Regla pura: qué falta y a qué pantalla ir. */
export function onboardingOf(state: UserState, consents: Consents, today: string): Onboarding {
  if (!state.body) return { status: "pendiente", next: "/anamnesis" };
  if ("problem" in sanitizeBody(state.body, today)) return { status: "requiere_actualizacion", next: "/anamnesis" };
  const health = consents.datos_salud;
  if (!health.current)
    return {
      status: health.granted ? "requiere_actualizacion" : "pendiente_consentimiento",
      next: "/anamnesis?paso=privacidad",
    };
  if (!state.profile) return { status: "pendiente_personalidad", next: "/personalidad" };
  return { status: "completo", next: null };
}

export async function getOnboarding(userId: string): Promise<Onboarding> {
  const [state, consents] = await Promise.all([getState(userId), getConsents(userId)]);
  return onboardingOf(state, consents, todayIso());
}
