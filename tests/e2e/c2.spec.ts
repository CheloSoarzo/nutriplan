// Fase C2: minutas guardadas, edición, PDFs, lista de compras y asistente. Todo sin Gemini (AI_PROVIDER=mock no
// interviene: la minuta y los PDF no usan IA). Cada prueba usa su propia cuenta en PostgreSQL.
// Las capturas van a test-results/fase-c2.
import type { Page } from "@playwright/test";
import { expect, test, signIn, completeOnboarding, E2E_BODY, ask } from "./fixtures";
import { localDate } from "../../src/core/dates";

const TODAY = localDate();
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/fase-c2/${name}.png`, fullPage: true });

type Day = { date: string; planId: string; version: number; refs: string[]; meals: { slot: string; title: string; locked: boolean }[] };
async function days(page: Page, from = TODAY, to = TODAY): Promise<Day[]> {
  const r = await page.request.get(`/api/plans?desde=${from}&hasta=${to}`);
  expect(r.ok()).toBe(true);
  return (await r.json()).days;
}
const refOf = (d: Day, slot: string) => d.refs[d.meals.findIndex((m) => m.slot === slot)];

async function confirmChange(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Revisa el cambio" });
  const before = page.url();
  await dialog.getByRole("button", { name: "Confirmar cambio" }).click();
  // Solo cuando el servidor confirma, la pantalla pasa a la versión nueva de la minuta y dice «guardado».
  await page.waitForURL((u) => u.toString() !== before);
  await expect(page.getByTestId("cambio-guardado")).toBeVisible();
  await expect(dialog).toHaveCount(0);
}

test("flujo de aceptación C2: preferencias, rutina, minuta semanal, cambios, PDFs, compras, registro y otro dispositivo", async ({ page, browser }) => {
  test.setTimeout(180_000);
  // 1. Preferencias (alergia estricta y algo que no le gusta).
  const pref = await page.request.put("/api/preferences", {
    data: { version: 0, items: [{ kind: "alergia", itemType: "alergeno", itemId: "mani" }, { kind: "no_gusta", itemType: "categoria", itemId: "pescados_mariscos" }] },
  });
  expect(pref.ok()).toBe(true);

  // 2. Rutina: desayuno, almuerzo y once, hasta 30 minutos para cocinar.
  await page.goto("/plan/generar");
  await page.getByRole("radio", { name: "Semana", exact: true }).click();
  await page.getByRole("radio", { name: "Hoy", exact: true }).click();
  await page.getByRole("button", { name: "Desayuno, almuerzo y once", exact: true }).click();
  await page.getByRole("radio", { name: "Hasta 30 min" }).click();
  await shot(page, "01-generador");

  // 3. Minuta semanal generada y guardada en el servidor.
  await page.getByRole("button", { name: "Generar minuta" }).click();
  await expect(page).toHaveURL(/\/plan\?dia=.*nueva=1/);
  await expect(page.getByText("Tu minuta guardada")).toBeVisible();
  await expect(page.getByText("Versión 1")).toBeVisible();
  const [d0] = await days(page);
  expect(d0.meals.map((m) => m.slot)).toEqual(["desayuno", "almuerzo", "once"]);
  // 4. Revisar: no hay pescado ni maní en toda la semana.
  const plan = await (await page.request.get(`/api/plans/${d0.planId}`)).json();
  expect(plan.plan.days).toHaveLength(7);
  const ids = plan.plan.days.flatMap((d: { meals: { items: { foodId: string }[] }[] }) => d.meals.flatMap((m) => m.items.map((i) => i.foodId)));
  expect(ids.some((i: string) => /mani|merluza|atun|jurel|salmon|tilapia|reineta/.test(i))).toBe(false);
  await shot(page, "02-minuta-semanal");

  // 4b. Desde el asistente (?cambiar=…): se abre «Otro plato» con la opción pedida ya en vista previa; sin confirmar no cambia.
  await page.goto(`/comida/${refOf(d0, "almuerzo")}`);
  await page.getByRole("button", { name: "Otro plato" }).click();
  const opts2 = page.getByTestId("opciones-plato").getByRole("button");
  await expect(opts2.first()).toBeVisible();
  const wantedTitle = (await opts2.first().locator("span").first().textContent())!.trim();
  const word = wantedTitle.split(/\s+/).find((w) => w.length > 4)!;
  await page.goto(`/comida/${refOf(d0, "almuerzo")}?cambiar=${encodeURIComponent(`quiero ${word}`)}`);
  await expect(page.getByRole("dialog", { name: "Revisa el cambio" })).toContainText(new RegExp(`Cambiar por .*${word}`, "i"));
  await page.getByRole("button", { name: "Cancelar" }).click();
  expect((await days(page))[0].meals.find((m) => m.slot === "almuerzo")!.title).toBe(d0.meals.find((m) => m.slot === "almuerzo")!.title);

  // 5. Cambiar un plato (con vista previa del efecto antes de guardar).
  await page.goto(`/comida/${refOf(d0, "almuerzo")}`);
  await page.getByRole("button", { name: "Otro plato" }).click();
  const options = page.getByTestId("opciones-plato").getByRole("button");
  await expect(options.first()).toBeVisible();
  await options.first().click();
  await expect(page.getByRole("dialog", { name: "Revisa el cambio" })).toContainText("Esta comida:");
  await shot(page, "03-cambio-plato-vista-previa");
  await confirmChange(page);

  // 6. Modificar la porción.
  await page.getByRole("button", { name: "Porción" }).nth(1).click();
  await confirmChange(page);

  // 7. Bloquear la comida y regenerar el día: la bloqueada se mantiene.
  await page.getByTestId("bloquear").click();
  await confirmChange(page);
  await expect(page.getByTestId("bloquear")).toContainText("Desbloquear");
  const locked = (await days(page))[0];
  const lockedTitle = locked.meals.find((m) => m.slot === "almuerzo")!.title;
  expect(locked.meals.find((m) => m.slot === "almuerzo")!.locked).toBe(true);
  await page.getByRole("button", { name: /Regenerar este día/ }).click();
  await confirmChange(page);
  const regen = (await days(page))[0];
  expect(regen.meals.find((m) => m.slot === "almuerzo")!.title).toBe(lockedTitle);
  expect(regen.version).toBe(5);

  // Equivalencias de un ingrediente (se muestra el efecto; no se guarda sin confirmar).
  const swap = page.getByRole("button", { name: "Cambiar", exact: true }).first();
  await expect(swap).toBeVisible();
  await swap.click();
  await shot(page, "04-equivalencias");

  // 8. Descargar los tres PDF (y blanco y negro): privados, sin caché pública.
  await page.goto(`/plan/descargar?minuta=${d0.planId}`);
  await shot(page, "05-descargar");
  const dl = page.waitForEvent("download");
  await page.getByTestId("descargar-pdf").click();
  expect((await dl).suggestedFilename()).toMatch(/\.pdf$/);
  for (const q of ["formato=a", "formato=b", "formato=c", "formato=a&bn=1&kcal=0&macros=0"]) {
    const r = await page.request.get(`/api/plans/${d0.planId}/pdf?${q}`);
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toContain("application/pdf");
    expect(r.headers()["cache-control"]).toContain("no-store");
    expect(r.headers()["cache-control"]).toContain("private");
    expect((await r.body()).subarray(0, 5).toString()).toBe("%PDF-");
  }

  // 9. Lista de compras: marcar lo comprado y agregar algo propio.
  await page.goto("/compras");
  const first = page.getByTestId("item-compra").first();
  await expect(first).toBeVisible();
  const mark = first.getByRole("button", { name: /^Marcar / });
  const itemName = ((await mark.getAttribute("aria-label")) ?? "").replace(/^Marcar /, "");
  await mark.click();
  await expect(first.getByRole("button", { name: `Desmarcar ${itemName}` })).toBeVisible();
  await page.getByLabel("Qué agregar").fill("Servilletas");
  await page.getByLabel("Cuánto").fill("1 paquete");
  await page.getByRole("button", { name: "Agregar" }).click();
  await expect(page.getByText("Servilletas")).toBeVisible();
  await shot(page, "06-lista-compras");

  // 10. Registrar una comida de la minuta («Me la comí tal cual», con confirmación).
  const before = (await (await page.request.get(`/api/day?date=${TODAY}`)).json()).day.balance.consumed.kcal;
  await page.goto(`/comida/${refOf(regen, "desayuno")}`);
  await page.getByRole("button", { name: "Me la comí tal cual" }).click();
  await expect(page.getByTestId("confirmar-plan")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar registro" }).click();
  await expect(page.getByTestId("plan-registrada")).toBeVisible();

  // 11. Balance actualizado por el servidor; lo planificado no cuenta como consumido.
  const after = (await (await page.request.get(`/api/day?date=${TODAY}`)).json()).day.balance.consumed.kcal;
  expect(after).toBeGreaterThan(before);
  // Registrar dos veces la misma comida de la minuta no duplica.
  const again = await page.request.post("/api/meals", { data: { date: TODAY, origin: "plan", slot: "desayuno", plannedMealId: refOf(regen, "desayuno"), idempotencyKey: `dup-${Date.now()}` } });
  expect(again.status(), await again.text()).toBe(409);

  // 12. Cerrar sesión.
  const email = await page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.email as string);
  await page.goto("/ajustes");
  // Un toque antes de que la pantalla termine de cargar no hace nada (observado en Firefox y WebKit con carga): se
  // espera a que esté lista, como haría una persona que ve el botón.
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  expect((await page.request.get(`/api/plans/${d0.planId}`)).status()).toBe(401);
  expect((await page.request.get(`/api/plans/${d0.planId}/pdf?formato=a`)).status()).toBe(401);

  // 13. Otro dispositivo: la misma cuenta recupera la minuta, sus versiones, la lista y el registro.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await signIn(other, email);
  const view = await (await other.request.get(`/api/plans/${d0.planId}`)).json();
  expect(view.plan.version).toBe(5);
  expect(view.plan.versions).toHaveLength(5);
  const shop = await (await other.request.get(`/api/shopping`)).json();
  expect(shop.items.some((i: { name: string; checked: boolean }) => i.name === itemName && i.checked)).toBe(true);
  expect(shop.items.some((i: { name: string; manual: boolean }) => i.name === "Servilletas" && i.manual)).toBe(true);
  await other.goto(`/plan?dia=${TODAY}`);
  await expect(other.getByText("Tu minuta guardada")).toBeVisible();
  await ctx.close();
});

test("otra cuenta no ve ni descarga la minuta de la primera", async ({ page, browser }) => {
  const r = await page.request.post("/api/plans", { data: { period: "dia", start: TODAY, idempotencyKey: `aisl-${Date.now()}` } });
  expect(r.status()).toBe(201);
  const id = (await r.json()).plan.id;
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await signIn(other);
  await completeOnboarding(other);
  expect((await other.request.get(`/api/plans/${id}`)).status()).toBe(404);
  expect((await other.request.get(`/api/plans/${id}/pdf?formato=a`)).status()).toBe(404);
  expect((await other.request.patch(`/api/plans/${id}`, { data: { op: "lock", date: TODAY, idx: 0, locked: true, baseVersion: 1 } })).status()).toBe(404);
  await ctx.close();
});

test("minutas distintas: vegetariana con 5 comidas", async ({ page }) => {
  await page.request.patch("/api/state", { data: { body: { ...E2E_BODY, restrictions: ["Vegetariano"] } } });
  await page.goto("/plan/generar");
  await page.getByRole("radio", { name: "Un día" }).click();
  await page.getByRole("radio", { name: "Hoy", exact: true }).click();
  await page.getByRole("button", { name: "Con colación (5 comidas)" }).click();
  await page.getByRole("button", { name: "Generar minuta" }).click();
  await expect(page.getByText("Tu minuta guardada")).toBeVisible();
  const [d] = await days(page);
  expect(d.meals.map((m) => m.slot)).toEqual(expect.arrayContaining(["desayuno", "colacion", "almuerzo", "once", "cena"]));
  const plan = await (await page.request.get(`/api/plans/${d.planId}`)).json();
  const ids: string[] = plan.plan.days[0].meals.flatMap((m: { items: { foodId: string }[] }) => m.items.map((i) => i.foodId));
  expect(ids.some((i) => /pollo|vacuno|carne|cerdo|pavo|atun|jurel|merluza|tilapia|salmon/.test(i))).toBe(false);
  await shot(page, "07-minuta-vegetariana-5-comidas");
});

test("si no se puede generar, explica por qué (sin minuta falsa)", async ({ page }) => {
  // Solo una comida al día: el servidor la rechaza con una explicación.
  const r = await page.request.post("/api/plans", { data: { period: "semana", start: TODAY, slots: [{ slot: "almuerzo", time: "13:30" }], idempotencyKey: `uno-${Date.now()}` } });
  expect(r.status()).toBe(422);
  expect((await r.json()).error).toBeTruthy();
  expect((await (await page.request.get("/api/plans")).json()).plans).toHaveLength(0);
});

test("asistente: pedidos de minuta sin IA, con acciones que llevan a confirmar", async ({ page }) => {
  await ask(page, "Hazme una minuta para la próxima semana");
  await expect(page.getByRole("button", { name: "Revisar y generar" })).toBeVisible();
  await page.getByRole("button", { name: "Revisar y generar" }).click();
  await expect(page).toHaveURL(/\/plan\/generar\?periodo=semana&inicio=/);
  // Nada se guardó por pedirlo en el chat.
  expect((await (await page.request.get("/api/plans")).json()).plans).toHaveLength(0);
  await page.getByRole("button", { name: "Generar minuta" }).click();
  await expect(page).toHaveURL(/nueva=1/);
  await ask(page, "Muéstrame mi lista de supermercado");
  await expect(page.getByRole("button", { name: "Abrir mi lista de compras" })).toBeVisible();
  await ask(page, "Descarga mi minuta");
  await expect(page.getByRole("button", { name: "Descargar mi minuta" })).toBeVisible();
  await shot(page, "08-asistente-minuta");
  await page.getByRole("button", { name: "Descargar mi minuta" }).click();
  await expect(page).toHaveURL(/\/plan\/descargar\?minuta=/);
});
