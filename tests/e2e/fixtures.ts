import { test as base, expect, type Page } from "@playwright/test";

let n = 0;
/** Inicia sesión con enlace mágico (correo local de desarrollo) como una persona nueva. */
export async function signIn(page: Page, email = `e2e_${Date.now()}_${process.pid}_${++n}@ejemplo.cl`) {
  const r = await page.request.post("/api/auth/sign-in/magic-link", {
    data: { email, callbackURL: "/hoy" },
    headers: { origin: "http://localhost:3000" },
  });
  expect(r.ok()).toBe(true);
  await page.goto("/dev/correos");
  const link = page.locator("li", { hasText: email }).getByRole("link", { name: "Entrar con este enlace" }).first();
  const href = await link.getAttribute("href");
  await page.goto(href!);
  await expect(page).toHaveURL(/\/hoy/);
  return email;
}

/** Cada prueba parte con su propia cuenta: datos aislados como en producción. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    await signIn(page);
    await use(page);
  },
});
export { expect };
