import { test as base, expect, type Page } from "@playwright/test";
import { computeTargets, type BodyProfile } from "../../src/core/targets";
import { todayIso } from "../../src/mocks/plan";

let n = 0;

/** Perfil explícito de las pruebas (no datos de demostración): adulto, sin condiciones de salud ni alergias. */
export const E2E_BODY: BodyProfile = {
  name: "Prueba E2E",
  birthDate: "1992-03-14",
  sex: "masculino",
  heightCm: 178,
  weightKg: 81,
  goal: "Comer mejor",
  sports: ["Pesas", "Ciclismo ruta"],
  restrictions: [],
  allergies: "",
  dislikes: "",
  mealsPerDay: "4",
  health: [],
  competition: null,
  updatedAt: "2026-12-13T00:00:00.000Z",
};

/** Objetivos que el motor calcula para el perfil de prueba (las pruebas no dependen de números fijos). */
export const E2E_TARGETS = computeTargets(E2E_BODY, todayIso());
export const kcal = (n: number) => n.toLocaleString("es-CL");

/** Inicia sesión con enlace mágico (correo local de desarrollo). Devuelve el correo; no completa el perfil. */
export async function signIn(page: Page, email = `e2e_${Date.now()}_${process.pid}_${++n}@ejemplo.cl`) {
  const r = await page.request.post("/api/auth/sign-in/magic-link", {
    data: { email, callbackURL: "/hoy", newUserCallbackURL: "/anamnesis" },
    headers: { origin: "http://localhost:3000" },
  });
  expect(r.ok()).toBe(true);
  await page.goto("/dev/correos");
  const link = page.locator("li", { hasText: email }).getByRole("link", { name: "Entrar con este enlace" }).first();
  const href = await link.getAttribute("href");
  await page.goto(href!);
  // Cuenta nueva: el servidor la manda a completar el perfil; una cuenta completa entra a Hoy.
  await expect(page).toHaveURL(/\/(hoy|anamnesis)/);
  return email;
}

/** Completa el onboarding por la API (perfil, consentimiento de datos de salud y trato), como lo haría la persona. */
export async function completeOnboarding(page: Page, body: BodyProfile = E2E_BODY) {
  const consent = await page.request.post("/api/consent", { data: { kind: "datos_salud", granted: true } });
  expect(consent.ok()).toBe(true);
  const st = await page.request.patch("/api/state", { data: { body, profile: {} } });
  expect(st.ok()).toBe(true);
}

/** Guarda datos explícitos de la prueba en la cuenta (evaluaciones, medidas…). */
export async function seed(page: Page, patch: Record<string, unknown>) {
  const r = await page.request.patch("/api/state", { data: patch });
  expect(r.ok()).toBe(true);
}

/** Cada prueba parte con su propia cuenta, ya con el onboarding completo: datos aislados como en producción. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    await signIn(page);
    await completeOnboarding(page);
    await use(page);
  },
});
export { expect };
