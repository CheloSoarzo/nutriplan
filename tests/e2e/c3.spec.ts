// Fase C3: Modo vida real, Momento FUN, despensa y sobras, compras inteligentes, presupuesto, meal prep y asistente.
// Todo sin Gemini (AI_PROVIDER=mock no interviene: nada de esto usa IA). Cada prueba usa su propia cuenta.
// Capturas en test-results/fase-c3.
import type { Page } from "@playwright/test";
import { expect, test, ask } from "./fixtures";
import { addDays, localDate } from "../../src/core/dates";

const TODAY = localDate();
const shot = (page: Page, name: string, full = true) => page.screenshot({ path: `test-results/fase-c3/${name}.png`, fullPage: full });

type Day = { date: string; weekday: string; planId: string; version: number; refs: string[]; meals: { idx: number; slot: string; title: string; fun?: boolean; eatOut?: unknown; recipeId: string | null }[]; trainings: unknown[]; target: { kcal: number } };
async function week(page: Page): Promise<Day[]> {
  const r = await page.request.get(`/api/plans?desde=${TODAY}&hasta=${addDays(TODAY, 6)}`);
  expect(r.ok()).toBe(true);
  return (await r.json()).days;
}
async function generateWeek(page: Page) {
  const r = await page.request.post("/api/plans", { data: { period: "semana", start: TODAY, idempotencyKey: `e2e-c3-${Date.now()}` } });
  expect(r.status()).toBe(201);
}
const picker = (page: Page) => page.getByRole("group", { name: "Comidas de tu minuta" }).or(page.getByRole("radiogroup", { name: "Comidas de tu minuta" }));

/** El botón está a la vista y nada lo tapa (barra inferior, botón flotante, encabezado). */
async function expectTappable(page: Page, name: string) {
  const btn = page.getByRole("button", { name, exact: true }).last();
  await btn.scrollIntoViewIfNeeded();
  const box = (await btn.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  const top = await page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y);
    return el?.closest("button")?.textContent?.trim() ?? el?.tagName;
  }, [box.x + box.width / 2, box.y + box.height / 2]);
  expect(top).toContain(name);
}

async function confirmSheet(page: Page, label = "Confirmar cambio") {
  const dialog = page.getByRole("dialog", { name: "Revisa el cambio" });
  await expect(dialog.getByRole("button", { name: label })).toBeVisible();
  await expect(dialog.getByTestId("efecto-dia").first()).toBeVisible();
  await expectTappable(page, label);
  return dialog;
}

test("aceptación C3: minuta, despensa, compras, meal prep, vida real, pizza el sábado y sin IA", async ({ page }) => {
  test.setTimeout(240_000);
  await generateWeek(page);
  const d0 = await week(page);
  const planId = d0[0].planId;

  // Lo registrado en el diario no cambia con nada de lo que sigue.
  const first = d0[0];
  const log = await page.request.post("/api/meals", {
    data: { date: first.date, time: "08:00", slot: first.meals[0].slot === "colacion" ? "colacion" : first.meals[0].slot, origin: "plan", plannedMealId: first.refs[0], idempotencyKey: `e2e-c3-log-${Date.now()}` },
  });
  expect(log.status()).toBe(201);
  const diary0 = await (await page.request.get(`/api/meals?date=${TODAY}`)).json();

  // 1. Plan: una sola entrada clara al Modo vida real (desde 14/12 Hoy queda solo con lo del día).
  await page.goto("/plan");
  // Igual que el resto de la suite: esperar la carga inicial antes de tocar un enlace (next/link puede perder un toque
  // durante la hidratación en WebKit/Firefox; ver COMPATIBILIDAD_NAVEGADORES.md).
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("entrada-vida-real")).toHaveCount(1);
  await page.getByTestId("entrada-vida-real").click();
  await expect(page).toHaveURL(/\/vida-real$/);
  await expect(page.getByText("No tengo tiempo")).toBeVisible();
  await shot(page, "01-modo-vida-real");

  // 2. Despensa: agregar del catálogo y a mano; nada se descuenta solo.
  await page.goto("/despensa");
  await page.waitForLoadState("networkidle"); // WebKit: un texto escrito antes de hidratar se pierde (COMPATIBILIDAD_NAVEGADORES.md)
  await page.getByTestId("despensa-buscar").fill("papa");
  await page.getByRole("listbox", { name: "Resultados" }).getByRole("option").first().click();
  await page.getByTestId("despensa-cantidad").fill("1000");
  await page.getByTestId("despensa-agregar").click();
  await expect(page.getByRole("status")).toContainText("quedó en tu despensa");
  await page.getByTestId("despensa-nombre").fill("Ají de la casa");
  await page.getByTestId("despensa-agregar").click();
  await expect(page.getByTestId("item-despensa")).toHaveCount(2);
  await shot(page, "02-despensa");
  // Sobra con fecha y lugar.
  await page.getByTestId("tab-sobras").click();
  await page.getByTestId("sobra-nombre").fill("Arroz graneado");
  await page.getByTestId("sobra-guardar").click();
  await expect(page.getByTestId("item-sobra")).toContainText("úsala a más tardar");
  await shot(page, "03-sobras");

  // 3. Compras inteligentes: lo que tienes, lo que falta, marcar y pasar a la despensa.
  await page.goto("/compras");
  await expect(page.getByTestId("item-compra").first()).toBeVisible();
  await page.getByTestId("item-compra").first().getByRole("button", { name: /^Marcar/ }).click();
  await expect(page.getByTestId("pasar-despensa")).toBeVisible();
  await shot(page, "04-compras-inteligentes");
  await page.getByTestId("pasar-despensa").click();
  await expect(page.getByRole("status")).toContainText("Pasamos a tu despensa");

  // 4. Meal prep con PDF.
  await page.goto("/meal-prep");
  await expect(page.getByTestId("sesion-prep").first()).toBeVisible();
  await shot(page, "05-meal-prep");
  const pdfHref = await page.getByTestId("pdf-prep").getAttribute("href");
  const pdf = await page.request.get(pdfHref!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  await page.getByTestId("guardar-prep").click();
  await expect(page.getByRole("status")).toContainText("Meal prep guardado");

  // 5. Momento FUN: pizza el sábado (o el último día con cena), con el efecto del día y sin compensar.
  const saturday = d0.find((d) => new Date(`${d.date}T12:00:00Z`).getUTCDay() === 6) ?? d0[d0.length - 1];
  await page.goto("/vida-real/fun");
  await page.getByTestId("fun-fun_pizza").click();
  const dayLabel = saturday.date === TODAY ? "Hoy" : saturday.date === addDays(TODAY, 1) ? "Mañana" : `${saturday.weekday} ${Number(saturday.date.slice(8))}`;
  const satRow = picker(page).locator("div").filter({ has: page.getByText(dayLabel, { exact: true }) }).last();
  await satRow.getByRole("radio").filter({ hasText: /Cena|Almuerzo/ }).last().click();
  await page.getByRole("button", { name: "Revisar el día" }).click();
  const funSheet = await confirmSheet(page, "Agregar a mi minuta");
  await expect(funSheet).not.toContainText(/trampa|castigo|ayuno|compensa con/i);
  await shot(page, "06-momento-fun-vista-previa", false);
  await funSheet.getByRole("button", { name: "Agregar a mi minuta" }).click();
  await expect(page.getByRole("status")).toContainText("Momento FUN");
  expect((await week(page)).find((d) => d.date === saturday.date)!.meals.some((m) => m.fun && m.recipeId === "fun_pizza")).toBe(true);

  // 6. No tengo tiempo: 10 minutos, cambiar una cena pendiente.
  await page.goto("/vida-real/sin-tiempo");
  await page.getByTestId("tiempo-10").click();
  await picker(page).getByRole("checkbox").filter({ hasText: "Cena" }).nth(1).click();
  await page.getByRole("button", { name: "Ver efecto en mi minuta" }).click();
  await confirmSheet(page);
  await shot(page, "07-sin-tiempo-vista-previa", false);
  await page.getByRole("dialog", { name: "Revisa el cambio" }).getByRole("button", { name: "Confirmar cambio" }).click();
  await expect(page.getByRole("status")).toContainText("Listo");
  // La app actualiza la pantalla después de confirmar: se espera a que termine antes de ir a otra (WebKit es más lento).
  await page.waitForLoadState("networkidle");

  // 7. Tengo comida en casa: recetas con lo que hay. (Si la actualización tardía de la pantalla anterior interrumpe
  // la navegación, se repite una vez, como en d.spec.)
  await page.goto("/vida-real/en-casa").catch(() => page.goto("/vida-real/en-casa"));
  await expect(page.getByTestId("opcion-cocina").first()).toBeVisible();
  await shot(page, "08-cocina-con-lo-que-tienes");

  // 8. Voy a comer afuera: casino, estimación, marcar en la minuta.
  await page.goto("/vida-real/afuera");
  await page.getByTestId("lugar-casino").click();
  await picker(page).getByRole("radio").filter({ hasText: "Almuerzo" }).nth(1).click();
  await page.getByRole("button", { name: "Ver opciones" }).click();
  await expect(page.getByTestId("opcion-afuera").first()).toContainText("estimado");
  await expect(page.getByText(/no podemos garantizar/i)).toBeVisible();
  await shot(page, "09-comer-afuera");
  await page.getByTestId("opcion-afuera").first().getByRole("button", { name: "Elegir" }).click();
  await confirmSheet(page);
  await page.getByRole("dialog", { name: "Revisa el cambio" }).getByRole("button", { name: "Confirmar cambio" }).click();
  await expect(page.getByRole("status")).toContainText("registra lo que realmente comiste");

  // 9. Ando corto de plata: presupuesto, un precio propio y una minuta más económica.
  await page.goto("/vida-real/presupuesto");
  await page.getByTestId("monto-presupuesto").fill("30000");
  await page.getByRole("button", { name: "Guardar presupuesto" }).click();
  await expect(page.getByRole("status")).toContainText("Presupuesto guardado");
  await page.getByTestId("precio-alimento").fill("lentejas");
  await page.getByRole("listbox", { name: "Resultados" }).getByRole("option").first().click();
  await page.getByTestId("precio-monto").fill("1990");
  await page.getByTestId("precio-gramos").fill("1000");
  await page.getByRole("button", { name: "Guardar precio" }).click();
  await expect(page.getByRole("status")).toContainText("Precio guardado");
  await expect(page.getByTestId("estado-presupuesto")).toBeVisible();
  await shot(page, "10-presupuesto");
  await page.getByTestId("minuta-economica").click();
  await confirmSheet(page);
  await page.getByRole("dialog", { name: "Revisa el cambio" }).getByRole("button", { name: "Confirmar cambio" }).click();
  await expect(page.getByRole("status")).toContainText("más económica");
  // La pizza del sábado (bloqueada) sigue ahí.
  expect((await week(page)).find((d) => d.date === saturday.date)!.meals.some((m) => m.fun)).toBe(true);

  // 10. Cambió mi entrenamiento: mañana, 2 horas de running.
  await page.goto("/vida-real/entrenamiento");
  await page.getByRole("button", { name: "Mañana" }).click();
  await page.getByRole("button", { name: "Agregar" }).click();
  await page.getByRole("spinbutton").first().fill("120");
  await page.getByRole("button", { name: "Ver efecto en mi alimentación" }).click();
  const tr = await confirmSheet(page);
  await expect(tr).toContainText("Referencia del día");
  await shot(page, "11-cambio-entrenamiento", false);
  await tr.getByRole("button", { name: "Confirmar cambio" }).click();
  await expect(page.getByRole("status")).toContainText("entrenamiento");

  // 11. El diario no cambió.
  const diary1 = await (await page.request.get(`/api/meals?date=${TODAY}`)).json();
  expect(JSON.stringify(diary1)).toBe(JSON.stringify(diary0));

  // 12. Asistente: frases de vida real resueltas sin IA, abren el flujo con confirmación.
  await ask(page, "Me sobró arroz");
  await expect(page.getByRole("button", { name: "Registrar sobra" })).toBeVisible();
  await ask(page, "Quiero comer pizza el sábado");
  await expect(page.getByRole("button", { name: "Momento FUN" })).toBeVisible();
  await shot(page, "12-asistente-vida-real");
  expect(planId).toBeTruthy();
});

test("PDF compacto y exportación v5 con lo nuevo", async ({ page }) => {
  await generateWeek(page);
  const [d] = await week(page);
  const pdf = await page.request.get(`/api/plans/${d.planId}/pdf?formato=d`);
  expect(pdf.status()).toBe(200);
  const add = await page.request.post("/api/pantry", { data: { foodId: "papa", quantity: 500, idempotencyKey: "e2e-pan-000001" } });
  expect(add.status()).toBe(201);
  const x = await (await page.request.get("/api/account/export")).json();
  expect(x.formato).toBe("eat4fun-exportacion-v6");
  expect(x.despensa).toHaveLength(1);
});

test("aislamiento y origen: otra cuenta no ve la despensa; un sitio ajeno no puede escribir", async ({ page, browser }) => {
  const add = await page.request.post("/api/pantry", { data: { name: "Secreto", idempotencyKey: "e2e-pan-iso-0001" } });
  const id = (await add.json()).item.id;
  const foreign = await page.request.post("/api/pantry", { data: { name: "x" }, headers: { origin: "https://malo.example" } });
  expect(foreign.status()).toBe(403);
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  const { signIn, completeOnboarding } = await import("./fixtures");
  await signIn(other);
  await completeOnboarding(other);
  expect((await (await other.request.get("/api/pantry")).json()).items).toEqual([]);
  expect((await other.request.patch(`/api/pantry/${id}`, { data: { version: 1, quantity: 1 } })).status()).toBe(404);
  expect((await other.request.delete(`/api/pantry/${id}`)).status()).toBe(404);
  await ctx.close();
});

test("móvil: la hoja de confirmación y el encabezado no quedan tapados; la hora es de 24 h", async ({ page }) => {
  await generateWeek(page);
  await page.goto("/plan/generar");
  // Selectores de hora 00–23 (nunca AM/PM).
  const hour = page.getByRole("combobox", { name: "Hora de almuerzo: hora" });
  await expect(hour.locator("option")).toHaveCount(24);
  await expect(hour.locator("option").last()).toHaveText("23");
  await page.goto("/vida-real/fun");
  // El encabezado fijo no tapa el contenido al desplazarse: el título queda visible y el primer botón también.
  await expect(page.getByRole("heading", { name: "Momento FUN" })).toBeVisible();
  await page.getByTestId("fun-fun_helado").click();
  await picker(page).getByRole("radio").filter({ hasText: /Once|Colación/ }).first().click();
  await page.getByRole("button", { name: "Revisar el día" }).click();
  await confirmSheet(page, "Agregar a mi minuta");
  await shot(page, "13-hoja-confirmacion-movil", false);
});
