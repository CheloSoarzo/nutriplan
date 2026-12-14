// Apertura pública: invitación a instalar eat4fun en celulares. Es EMULACIÓN (user agent y viewport): no reemplaza
// probar la instalación real en un iPhone con Safari ni en un Android con Chrome.
import { expect, test } from "@playwright/test";

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const IG_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0";
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

const optIn = () => localStorage.setItem("e4f-instalar-prueba", "1");

test.describe("invitación a instalar (iPhone emulado)", () => {
  test.use({ userAgent: IPHONE_UA });
  test("aparece una vez con los pasos de Safari, se descarta y no vuelve a insistir", async ({ page }) => {
    await page.addInitScript(optIn);
    await page.goto("/");
    const dlg = page.getByRole("dialog", { name: "¡Lleva eat4fun contigo!" });
    await expect(dlg).toBeVisible({ timeout: 10_000 });
    await expect(dlg.getByText("Instala eat4fun en tu celular y accede a tu alimentación, tus minutas y tu asistente en cualquier momento.")).toBeVisible();
    await expect(dlg.getByTestId("pasos-ios")).toContainText("Presiona Compartir");
    await expect(dlg.getByTestId("pasos-ios")).toContainText("Añadir a pantalla de inicio");
    await expect(dlg.getByTestId("pasos-ios")).toContainText("Presiona Añadir.");
    await dlg.getByRole("button", { name: "Listo" }).click();
    await expect(dlg).toBeHidden();
    await page.reload();
    await page.waitForTimeout(5_000);
    await expect(page.getByRole("dialog", { name: "¡Lleva eat4fun contigo!" })).toBeHidden();
  });
});

test.describe("invitación a instalar (navegador dentro de Instagram, emulado)", () => {
  test.use({ userAgent: IG_UA });
  test("explica cómo abrir eat4fun en Safari", async ({ page }) => {
    await page.addInitScript(optIn);
    await page.goto("/");
    const dlg = page.getByRole("dialog", { name: "¡Lleva eat4fun contigo!" });
    await expect(dlg.getByTestId("pasos-abrir-safari")).toContainText("Abrir en Safari", { timeout: 10_000 });
  });
});

test.describe("invitación a instalar (Android emulado)", () => {
  test.use({ userAgent: ANDROID_UA });
  test("ofrece «Instalar eat4fun» y «Ahora no»; sin instalador nativo muestra los pasos sin anunciar una instalación", async ({ page }) => {
    await page.addInitScript(optIn);
    await page.goto("/");
    const dlg = page.getByRole("dialog", { name: "¡Lleva eat4fun contigo!" });
    await expect(dlg).toBeVisible({ timeout: 10_000 });
    await expect(dlg.getByRole("button", { name: "Ahora no" })).toBeVisible();
    await dlg.getByRole("button", { name: "Instalar eat4fun" }).click();
    // En la emulación no hay instalador nativo (beforeinstallprompt): se muestran los pasos manuales.
    await expect(dlg.getByTestId("pasos-android")).toContainText("Instalar app");
    await expect(dlg.getByText("quedó instalada")).toHaveCount(0);
  });
});

test("en pantallas de ingreso y onboarding no aparece", async ({ page }) => {
  await page.addInitScript(optIn);
  await page.goto("/entrar");
  await page.waitForTimeout(5_000);
  await expect(page.getByRole("dialog", { name: "¡Lleva eat4fun contigo!" })).toHaveCount(0);
});

test("el manifest declara modo standalone, inicio e íconos (incluido maskable)", async ({ request }) => {
  const r = await request.get("/manifest.webmanifest");
  expect(r.ok()).toBe(true);
  const m = await r.json();
  expect(m.display).toBe("standalone");
  expect(m.start_url).toBe("/hoy?fuente=app");
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect(m.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
  for (const i of m.icons) expect((await request.get(i.src)).ok()).toBe(true);
  expect((await request.get("/sw.js")).ok()).toBe(true);
});
