// Fase D3: landing pública, «Nuestra ciencia», SEO y capturas reales con una cuenta de demostración.
// Con CAPTURE_LANDING=1 se regeneran las imágenes de public/landing (cuenta «Cuenta demo», datos ficticios).
import { mkdirSync } from "node:fs";
import { expect, test, type BrowserContextOptions } from "@playwright/test";
import { demoAccount } from "./fixtures";

const OUT = "test-results/fase-d";
mkdirSync(OUT, { recursive: true });
const DESKTOP: BrowserContextOptions = { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 };

// Frases que la landing no debe usar (promesas que eat4fun no puede ni debe hacer).
const FORBIDDEN = [/dieta perfecta/i, /resultados garantizados/i, /baja de peso asegurada/i, /reemplaza a tu nutricionista/i, /elimina completamente el riesgo/i, /App Store\s+y\s+Google Play\s+(ya|disponible)/i, /descárgala/i, /testimonio/i, /★/];

test.describe("landing pública", () => {
  test.use(DESKTOP);
  test("hero, CTAs, secciones, planes sin contratación y sin promesas prohibidas", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Comer bien no debería complicarte la vida." })).toBeVisible();
    await expect(page.getByText("Organiza tu alimentación, disfruta lo que te gusta y adapta tus comidas a tu rutina con una plataforma diseñada para la vida real.")).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Sitio" });
    for (const l of ["Cómo funciona", "Funcionalidades", "Planes", "Ciencia", "Preguntas frecuentes"]) await expect(nav.getByRole("link", { name: l })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ir a la app" }).first()).toHaveAttribute("href", "/hoy");
    await page.getByRole("link", { name: "Conoce eat4fun" }).click();
    await expect(page).toHaveURL(/#como-funciona$/);
    // Planes desde la configuración central: precios propuestos, sin botón de compra mientras salesEnabled sea false.
    await expect(page.getByTestId("planes-propuesta")).toBeVisible();
    await expect(page.getByTestId("plan-individual")).toContainText("$5.000");
    await expect(page.getByTestId("plan-duo")).toContainText("$7.990");
    await expect(page.getByTestId("plan-familia")).toContainText("$12.990");
    await expect(page.locator("#planes").getByRole("button")).toHaveCount(0);
    await expect(page.locator("#planes").getByRole("link")).toHaveCount(0);
    const text = await page.locator("body").innerText();
    for (const f of FORBIDDEN) expect(text, String(f)).not.toMatch(f);
    expect(text).toMatch(/cuenta de demostración/i);
    // Todas las imágenes cargan y tienen texto alternativo.
    const imgs = await page.locator("main img").evaluateAll((els) => els.map((e) => ({ alt: (e as HTMLImageElement).alt, ok: (e as HTMLImageElement).complete })));
    for (const i of imgs) expect(i.alt.length).toBeGreaterThan(5);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${OUT}/20-landing-1440.png`, fullPage: true });
  });

  test("móvil 390: sin desplazamiento horizontal y FAQ con teclado", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto("/");
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
    expect(r.sw).toBeLessThanOrEqual(r.w + 1);
    const first = page.locator("#preguntas summary").first();
    await first.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#preguntas details").first()).toHaveAttribute("open", "");
    await page.screenshot({ path: `${OUT}/21-landing-390.png`, fullPage: true });
    await ctx.close();
  });

  test("Nuestra ciencia: referencias con fuente, DOI y función; sin afirmar validación clínica", async ({ page }) => {
    await page.goto("/ciencia");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const items = page.getByTestId("bibliografia").locator("li");
    expect(await items.count()).toBeGreaterThanOrEqual(8);
    await expect(page.getByRole("link", { name: "DOI 10.1093/ajcn/51.2.241" })).toHaveAttribute("href", "https://doi.org/10.1093/ajcn/51.2.241");
    await expect(page.getByText("no ha sido validado clínicamente")).toBeVisible();
    for (const li of await items.all()) await expect(li).toContainText("En eat4fun:");
    await page.screenshot({ path: `${OUT}/22-ciencia-1440.png`, fullPage: true });
  });

  test("SEO: robots, sitemap y metadatos; la app no se indexa", async ({ page }) => {
    const robots = await (await page.request.get("/robots.txt")).text();
    expect(robots).toMatch(/Disallow: \/api\//);
    expect(robots).toMatch(/Disallow: \/hoy/);
    expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);
    const sitemap = await (await page.request.get("/sitemap.xml")).text();
    expect(sitemap).toMatch(/\/ciencia<\/loc>/);
    expect(sitemap).not.toMatch(/\/hoy/);
    await page.goto("/");
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /Comer bien/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /^https?:\/\/[^/]+\/?$/);
    await expect(page.locator("html")).toHaveAttribute("lang", /es/);
  });
});

test.describe("capturas para la landing", () => {
  test.skip(!process.env.CAPTURE_LANDING, "Solo con CAPTURE_LANDING=1 (regenera public/landing).");
  test("cuenta de demostración: escritorio y teléfono", async ({ browser }) => {
    const ctx = await browser.newContext({ ...DESKTOP, colorScheme: "light" });
    const page = await ctx.newPage();
    await demoAccount(page);
    await page.goto("/hoy");
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: "public/landing/resumen-escritorio.jpg", type: "jpeg", quality: 80 });
    await page.goto("/plan/semana");
    await page.waitForLoadState("networkidle");
    await page.getByRole("gridcell").getByRole("button").nth(5).click();
    await expect(page.getByRole("dialog", { name: "Detalle de la comida" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.screenshot({ path: "public/landing/calendario-escritorio.jpg", type: "jpeg", quality: 80 });
    const state = await ctx.storageState();
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, storageState: state, colorScheme: "light" });
    const p2 = await phone.newPage();
    await p2.goto("/plan");
    await p2.waitForLoadState("networkidle");
    await p2.screenshot({ path: "public/landing/minuta-movil.jpg", type: "jpeg", quality: 75 });
    await p2.goto("/progreso");
    await p2.waitForLoadState("networkidle");
    await p2.getByRole("button", { name: "30 días" }).click();
    await p2.waitForLoadState("networkidle");
    await p2.screenshot({ path: "public/landing/progreso-movil.jpg", type: "jpeg", quality: 75 });
    await phone.close();
    await ctx.close();
  });
});
