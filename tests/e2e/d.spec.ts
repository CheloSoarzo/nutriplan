// Fase D (0.9.1): experiencia multiplataforma. Escritorio (barra lateral, panel, calendario, progreso, documentos,
// asistente lateral), tablet, móvil, modo oscuro, teclado y PWA. Las capturas usan una cuenta de DEMOSTRACIÓN creada
// por la prueba (nombre «Cuenta demo»), con datos explícitos de la prueba: no son usuarios reales.
import { mkdirSync } from "node:fs";
import { expect, test, type Page, type BrowserContextOptions } from "@playwright/test";
import { DEMO_BODY, completeOnboarding, demoAccount, signIn } from "./fixtures";
import { localDate } from "../../src/core/dates";

const TODAY = localDate();
const OUT = "test-results/fase-d";
mkdirSync(OUT, { recursive: true });
const DESKTOP: BrowserContextOptions = { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 2, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36" };

/** Sin desplazamiento horizontal de la página (nada se sale de la pantalla). */
async function noHorizontalScroll(page: Page) {
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth }));
  expect(r.sw, `ancho del documento ${r.sw} > ventana ${r.w}`).toBeLessThanOrEqual(r.w + 1);
}

test.describe("escritorio 1440", () => {
  test.use(DESKTOP);
  test("barra lateral, panel con datos reales, calendario con panel lateral, progreso, documentos y asistente", async ({ page }) => {
    await demoAccount(page);
    await page.goto("/hoy");
    const side = page.getByRole("complementary", { name: "Navegación" });
    await expect(side).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeHidden();
    await expect(page.getByRole("link", { name: "Resumen", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Próximos días", { exact: true })).toBeVisible();
    await expect(page.getByText("Sin minuta para los próximos días")).toBeHidden();
    await noHorizontalScroll(page);
    await page.screenshot({ path: `${OUT}/01-escritorio-1440-resumen.png`, fullPage: true });

    // Asistente en panel lateral, sin salir de la pantalla; Escape lo cierra.
    await page.getByRole("button", { name: "Asistente" }).click();
    const panel = page.getByRole("complementary", { name: "Asistente" });
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL(/\/hoy/);
    await panel.getByLabel("Mensaje para el asistente").fill("¿Cuántas calorías me quedan?");
    await panel.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(panel.locator("p").filter({ hasText: /kcal|calor/i }).last()).toBeVisible();
    await page.screenshot({ path: `${OUT}/02-escritorio-asistente-lateral.png` });
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();

    // Calendario semanal: 7 días; elegir una comida abre el panel con ingredientes y operaciones.
    await page.goto("/plan/semana");
    await expect(page.getByRole("columnheader")).toHaveCount(8);
    await page.getByRole("gridcell").getByRole("button").first().click();
    const detail = page.getByRole("dialog", { name: "Detalle de la comida" });
    await expect(detail.getByRole("heading", { name: "Ingredientes" })).toBeVisible();
    await expect(detail.getByRole("button", { name: /Me la comí tal cual|Registrar/ }).first()).toBeVisible();
    await noHorizontalScroll(page);
    await page.screenshot({ path: `${OUT}/03-escritorio-calendario-semanal.png` });
    await detail.getByRole("button", { name: "Cerrar" }).click();

    // Centro de progreso: períodos y comparación, solo con lo registrado.
    await page.goto("/progreso");
    await expect(page.getByRole("heading", { name: "Tu alimentación en el tiempo" })).toBeVisible();
    await expect(page.getByText("Días con registro", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "7 días" }).click();
    await expect(page.getByRole("button", { name: "7 días" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("img", { name: /Energía registrada: 3 días con registro/ })).toBeVisible();
    // En 7 días hay una sola medición de peso: no se dibuja una evolución inventada.
    await expect(page.getByRole("img", { name: /Peso:/ })).toHaveCount(0);
    await page.getByRole("button", { name: "30 días" }).click();
    await expect(page.getByRole("img", { name: /Peso: 3 mediciones/ })).toBeVisible();
    await page.screenshot({ path: `${OUT}/04-escritorio-progreso.png`, fullPage: true });

    // Centro de documentos: una sola generación por clic (sin descargas duplicadas) y vista previa.
    await page.goto("/documentos");
    let pdfCalls = 0;
    page.on("request", (r) => /\/api\/plans\/[^/]+\/pdf/.test(r.url()) && pdfCalls++);
    const dl = page.waitForEvent("download");
    await page.getByTestId("doc-descargar").dblclick();
    const file = await dl;
    expect(file.suggestedFilename()).toMatch(/^eat4fun-minuta-detallada-\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(pdfCalls).toBe(1);
    const pdf = await page.request.get((await page.evaluate(() => location.origin)) + "/api/plans/" + (await (await page.request.get("/api/plans")).json()).plans[0].id + "/pdf?formato=c");
    expect(pdf.headers()["cache-control"]).toContain("no-store");
    await page.getByRole("button", { name: "Vista previa" }).click();
    await expect(page.locator("iframe[title='Vista previa del PDF']")).toBeVisible();
    await page.screenshot({ path: `${OUT}/05-escritorio-documentos.png` });
  });

  test("1920 y modo oscuro", async ({ browser }) => {
    for (const [name, opts] of [
      ["06-escritorio-1920-resumen", { ...DESKTOP, viewport: { width: 1920, height: 1080 } }],
      ["07-escritorio-oscuro-resumen", { ...DESKTOP, colorScheme: "dark" as const }],
    ] as const) {
      const ctx = await browser.newContext(opts);
      const page = await ctx.newPage();
      await demoAccount(page);
      await page.goto("/hoy");
      await expect(page.getByRole("complementary", { name: "Navegación" })).toBeVisible();
      if (name.includes("oscuro")) expect(await page.evaluate(() => document.documentElement.classList.contains("dark"))).toBe(true);
      await noHorizontalScroll(page);
      await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
      if (name.includes("oscuro")) {
        await page.goto("/plan/semana");
        await page.screenshot({ path: `${OUT}/08-escritorio-oscuro-calendario.png` });
      }
      await ctx.close();
    }
  });

  test("teclado: saltar al contenido y foco visible en la barra lateral", async ({ page, browserName }) => {
    // WebKit en macOS (como Safari) solo enfoca enlaces con Tab si está activo «resaltar cada elemento»; ahí la tecla
    // equivalente es ⌥+Tab. En Linux (CI) es Tab.
    const TAB = process.platform === "darwin" && browserName === "webkit" ? "Alt+Tab" : "Tab";
    await demoAccount(page);
    await page.goto("/hoy");
    await page.keyboard.press(TAB);
    const skip = page.getByRole("link", { name: "Saltar al contenido" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#contenido$/);
    await page.keyboard.press(TAB);
    const focused = await page.evaluate(() => getComputedStyle(document.activeElement as Element).outlineStyle);
    expect(focused).not.toBe("none");
  });
});

test.describe("anchos de pantalla", () => {
  test("320 a 1920 px: sin desplazamiento horizontal y navegación según el ancho", async ({ browser }) => {
    // 8 anchos × 8 pantallas: en Firefox y WebKit tarda más que el minuto por prueba (mismo control, más tiempo).
    test.slow();
    const ctx0 = await browser.newContext({ ...DESKTOP, deviceScaleFactor: 1 });
    const setup = await ctx0.newPage();
    const email = await signIn(setup);
    await completeOnboarding(setup, DEMO_BODY);
    expect((await setup.request.post("/api/plans", { data: { period: "semana", start: TODAY, idempotencyKey: `w-${Date.now()}` } })).status()).toBe(201);
    const state = await ctx0.storageState();
    await ctx0.close();
    void email;
    for (const w of [320, 375, 390, 430, 768, 1024, 1440, 1920]) {
      const mobile = w < 768;
      const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: w < 768 ? 800 : w < 1024 ? 1024 : 900 }, isMobile: mobile, hasTouch: w < 1024, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      for (const path of ["/hoy", "/plan", "/plan/semana", "/progreso", "/compras", "/documentos", "/juntos", "/ajustes"]) {
        await page.goto(path, { waitUntil: "domcontentloaded" }).catch(async () => page.goto(path));
        await expect(page.locator("main").first()).toBeVisible();
        await page.waitForLoadState("networkidle").catch(() => {});
        await noHorizontalScroll(page);
        if (w >= 1024) {
          await expect(page.getByRole("complementary", { name: "Navegación" }), `${w} ${path}`).toBeVisible();
          await expect(page.getByRole("navigation", { name: "Navegación principal" })).toBeHidden();
        } else {
          await expect(page.getByRole("navigation", { name: "Navegación principal" }), `${w} ${path}`).toBeVisible();
          await expect(page.getByRole("complementary", { name: "Navegación" })).toBeHidden();
        }
      }
      await ctx.close();
    }
  });

  test("tablet vertical y horizontal, y móvil", async ({ browser }) => {
    for (const [name, viewport, path] of [
      ["09-tablet-vertical-calendario", { width: 768, height: 1024 }, "/plan/semana"],
      ["10-tablet-horizontal-resumen", { width: 1024, height: 768 }, "/hoy"],
      ["11-tablet-horizontal-calendario", { width: 1024, height: 768 }, "/plan/semana"],
      ["12-movil-390-resumen", { width: 390, height: 844 }, "/hoy"],
      ["13-movil-390-progreso", { width: 390, height: 844 }, "/progreso"],
    ] as const) {
      const ctx = await browser.newContext({ viewport, isMobile: viewport.width < 768, hasTouch: true, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      await demoAccount(page);
      await page.goto(path);
      await expect(page.locator("main").first()).toBeVisible();
      await noHorizontalScroll(page);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: path !== "/plan/semana" });
      await ctx.close();
    }
  });
});

test("PWA: manifest, service worker sin datos personales y página sin conexión", async ({ page }) => {
  const m = await (await page.request.get("/manifest.webmanifest")).json();
  expect(m).toMatchObject({ name: "eat4fun", display: "standalone", scope: "/", lang: "es-CL" });
  expect(m.icons.some((i: { purpose: string }) => i.purpose === "maskable")).toBe(true);
  const sw = await (await page.request.get("/sw.js")).text();
  expect(sw).toContain('if (url.pathname.startsWith("/api/")) return;');
  expect(sw).not.toMatch(/cache\.put\(req, copy\)[\s\S]*navigate/);
  const off = await page.request.get("/sin-conexion");
  expect(off.ok()).toBe(true);
  expect(await off.text()).toContain("Sin conexión");
});

test("onboarding reanudable: una recarga conserva el paso y lo elegido, sin guardar datos de salud en el teléfono", async ({ page }) => {
  await signIn(page);
  await page.goto("/anamnesis");
  await page.getByRole("button", { name: "Ganar músculo" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Nombre").fill("Cuenta demo");
  await page.getByLabel("Estatura (cm)").fill("176");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Cuéntanos de ti" })).toBeVisible();
  await expect(page.getByLabel("Nombre")).toHaveValue("Cuenta demo");
  // La estatura (medida corporal) no se guardó en el dispositivo.
  await expect(page.getByLabel("Estatura (cm)")).toHaveValue("");
  const stored = await page.evaluate(() => sessionStorage.getItem("e4f-onboarding-borrador") ?? "");
  expect(stored).toContain("Ganar músculo");
  expect(stored).not.toMatch(/176|weight|height|health|allerg/i);
  await page.getByRole("button", { name: "Paso anterior" }).click();
  await expect(page.getByRole("button", { name: "Ganar músculo" })).toHaveAttribute("aria-pressed", "true");
});
