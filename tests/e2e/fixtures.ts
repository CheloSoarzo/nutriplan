import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { test as base, expect, type Page } from "@playwright/test";
import { computeTargets, type BodyProfile } from "../../src/core/targets";
import { todayIso } from "../../src/mocks/plan";
import { addDays, localDate } from "../../src/core/dates";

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

/**
 * Enlace mágico del correo local. Desde la fase B /dev/correos no existe en producción (las pruebas corren con
 * `npm run start`), así que se lee el archivo que el servidor escribe en su propio disco (.data/correos-dev.jsonl).
 */
export async function magicLinkFor(email: string, kind: "acceso" | "invitacion" = "acceso"): Promise<string> {
  const file = path.join(process.env.E4F_DATA_DIR ?? path.join(process.cwd(), ".data"), "correos-dev.jsonl");
  for (let i = 0; i < 40; i++) {
    const lines = existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [];
    const hit = lines
      .reverse()
      .map((l) => {
        try {
          return JSON.parse(l) as { to: string; url: string; kind?: string };
        } catch {
          return null;
        }
      })
      .find((m) => m?.to === email && (m.kind ?? "acceso") === kind);
    if (hit) return hit.url;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No llegó el enlace para ${email}`);
}

/** Inicia sesión con enlace mágico (correo local de desarrollo). Devuelve el correo; no completa el perfil. */
export async function signIn(page: Page, email = `e2e_${Date.now()}_${process.pid}_${++n}@ejemplo.cl`) {
  const r = await page.request.post("/api/auth/sign-in/magic-link", {
    data: { email, callbackURL: "/hoy", newUserCallbackURL: "/anamnesis" },
    headers: { origin: "http://localhost:3000" },
  });
  expect(r.ok()).toBe(true);
  await page.goto(await magicLinkFor(email));
  // Cuenta nueva: el servidor la manda a completar el perfil; una cuenta completa entra a Hoy.
  await expect(page).toHaveURL(/\/(hoy|anamnesis)/);
  // Esperar a que la pantalla termine sus cargas: si la prueba navega encima, WebKit registra como error de consola
  // cada solicitud propia cancelada («due to access control checks»), aunque no sea un error de la app.
  await page.waitForLoadState("networkidle").catch(() => {});
  return email;
}

/** Completa el onboarding por la API (perfil, consentimiento de datos de salud y trato), como lo haría la persona. */
export async function completeOnboarding(page: Page, body: BodyProfile = E2E_BODY) {
  const consent = await page.request.post("/api/consent", { data: { kind: "datos_salud", granted: true } });
  expect(consent.ok()).toBe(true);
  const st = await page.request.patch("/api/state", { data: { body, profile: {} } });
  expect(st.ok()).toBe(true);
}

/**
 * Cuenta de administración (fase E): solo correos completos de ADMIN_EMAILS (playwright.config.ts). Cada prueba
 * usa su propio correo para no compartir enlaces mágicos entre procesos.
 */
export async function signInAdmin(page: Page, tag: string) {
  await signIn(page, `e2e-admin-${tag}@ejemplo.cl`);
  await completeOnboarding(page);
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

/**
 * Escribe en el asistente y envía. Desde la fase B un enlace /asistente?q= solo deja el texto escrito (no se envía
 * solo): la prueba confirma eso y luego toca «Enviar», como la persona.
 */
export async function ask(page: Page, text: string) {
  await page.goto("/asistente?q=" + encodeURIComponent(text));
  const box = page.getByRole("textbox", { name: "Mensaje para el asistente" });
  await expect(box).toHaveValue(text);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
}

/** Cuenta de DEMOSTRACIÓN (fase D) para capturas: nombre «Cuenta demo», minuta de una semana, comidas de hoy y de
 *  dos días previos, agua y tres pesos. Datos explícitos de la prueba, no de personas reales. */
export const DEMO_BODY: BodyProfile = { ...E2E_BODY, name: "Cuenta demo" };
export async function demoAccount(page: Page) {
  await signIn(page);
  await completeOnboarding(page, DEMO_BODY);
  const plan = await page.request.post("/api/plans", { data: { period: "semana", start: localDate(), idempotencyKey: `d-${Date.now()}-${Math.random()}` } });
  expect(plan.status()).toBe(201);
  for (const [slot, items] of [
    ["desayuno", [{ ref: "catalog:avena", quantity: 60, unit: "g" }, { ref: "catalog:leche", quantity: 250, unit: "ml" }]],
    ["almuerzo", [{ ref: "catalog:arroz", quantity: 150, unit: "g" }, { ref: "catalog:pollo", quantity: 140, unit: "g" }]],
  ] as const) {
    const r = await page.request.post("/api/meals", { data: { date: localDate(), slot, origin: "manual", items } });
    expect(r.ok()).toBe(true);
  }
  for (const d of [-2, -1]) {
    const r = await page.request.post("/api/meals", { data: { date: addDays(localDate(), d), slot: "almuerzo", origin: "manual", items: [{ ref: "catalog:lentejas_cocidas", quantity: 250, unit: "g" }] } });
    expect(r.ok()).toBe(true);
  }
  expect((await page.request.post("/api/water", { data: { date: localDate(), ml: 500 } })).ok()).toBe(true);
  await seed(page, { measurements: [{ date: addDays(localDate(), -28), weightKg: 82.4 }, { date: addDays(localDate(), -14), weightKg: 81.9 }, { date: addDays(localDate(), -1), weightKg: 81.2 }] });
}

