// Fase B (0.8.0): diario de comidas real, hidratación, sincronización y correcciones complementarias.
// Cada prueba usa su propia cuenta (onboarding completo) contra PostgreSQL. Las capturas van a test-results/fase-b.
import type { Page } from "@playwright/test";
import { test as publicTest } from "@playwright/test";
import { expect, test, signIn, completeOnboarding, E2E_BODY, ask, magicLinkFor } from "./fixtures";
import { localDate, addDays } from "../../src/core/dates";

const TODAY = localDate();
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/fase-b/${name}.png`, fullPage: true });

/** Balance del día según el servidor. */
async function day(page: Page, date = TODAY) {
  // GET de solo lectura: un ECONNRESET del servidor de pruebas (conexión keep-alive cortada) se reintenta una vez.
  const get = () => page.request.get(`/api/day?date=${date}`);
  const r = await get().catch((e: Error) => (/ECONNRESET/.test(e.message) ? get() : Promise.reject(e)));
  expect(r.ok()).toBe(true);
  return (await r.json()).day as { balance: { consumed: { kcal: number }; remaining: { kcal: number } | null; target: { kcal: number } | null }; meals: { id: string; version: number; slot: string; plannedMealId: string | null; totals: { kcal: number } }[]; water: { totalMl: number } };
}

const postMeal = (page: Page, data: Record<string, unknown>) =>
  page.request.post("/api/meals", { data: { date: TODAY, slot: "almuerzo", origin: "manual", items: [{ ref: "catalog:arroz", quantity: 150, unit: "g" }], ...data } });

test("registro manual: buscar, ajustar, guardar; Hoy y el diario lo descuentan al tiro", async ({ page }) => {
  const before = await day(page);
  expect(before.balance.consumed.kcal).toBe(0);
  await page.goto("/hoy");
  await expect(page.getByTestId("consumido")).toContainText("0");
  await expect(page.getByTestId("consumido")).toContainText(/^0 de /);
  await expect(page.getByText(/El diario de comidas llega/)).toHaveCount(0);
  await page.goto("/registro");
  await page.getByRole("link", { name: "Buscar alimentos y registrar a mano" }).click();
  await page.getByRole("button", { name: "Agregar alimento" }).click();
  await page.getByLabel("Buscar alimento").fill("arroz");
  await page.getByRole("button", { name: "Arroz blanco cocido" }).click();
  await page.getByLabel("Momento").selectOption("almuerzo");
  await page.getByLabel("Cantidad de Arroz blanco cocido").fill("200");
  // Fase C1: energía declarada por USDA FDC (130 kcal/100 g), no 4/4/9 (antes 126,3).
  await expect(page.getByTestId("total-previo")).toContainText("260");
  await shot(page, "03-registro-manual");
  await page.getByRole("button", { name: "Guardar en mi diario" }).click();
  await expect(page.getByTestId("registro-confirmado")).toContainText("Guardado en tu diario");
  await expect(page.getByTestId("registro-confirmado")).toContainText("Almuerzo: 260 kcal");
  const after = await day(page);
  expect(after.balance.consumed.kcal).toBeCloseTo(260, 1);
  expect(after.balance.remaining!.kcal).toBe(Math.round(after.balance.target!.kcal - after.balance.consumed.kcal));
  await page.getByRole("link", { name: "Volver a Hoy" }).click();
  await expect(page.getByTestId("consumido")).toContainText("260");
  // Recarga inmediata: viene del servidor, no del teléfono.
  await page.reload();
  await expect(page.getByTestId("consumido")).toContainText("260");
  await shot(page, "01-hoy-con-registro");
});

test("texto: «dos huevos con una marraqueta y un café con leche» pide completar el café y no lo cuenta como cero", async ({ page }) => {
  await page.goto("/registro?modo=texto");
  await page.getByRole("textbox").fill("Me comí dos huevos con una marraqueta y un café con leche");
  await expect(page.getByText("Cafe con leche · sin datos")).toBeVisible();
  await page.getByRole("button", { name: "Revisar y confirmar" }).click();
  await expect(page.getByTestId("fila-alimento")).toHaveCount(3);
  await expect(page.getByText(/Falta completar: Cafe con leche/)).toBeVisible();
  const save = page.getByRole("button", { name: "Guardar en mi diario" });
  await expect(save).toBeDisabled();
  await shot(page, "04-registro-texto-desconocido");
  // Se crea con los valores de la etiqueta (por 200 ml).
  await page.getByRole("button", { name: "Crear alimento con sus valores" }).first().click();
  const form = page.getByTestId("crear-alimento");
  await form.getByLabel("Valores por (cantidad)").fill("200");
  await form.getByLabel("Unidad").selectOption("ml");
  await form.getByLabel("Proteínas (g)").fill("6");
  await form.getByLabel("Carbohidratos (g)").fill("10");
  await form.getByLabel("Grasas (g)").fill("2");
  await form.getByRole("button", { name: "Crear y usar" }).click();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByTestId("registro-confirmado")).toBeVisible();
  const d = await day(page);
  expect(d.meals).toHaveLength(1);
  // Fase C1: 2 huevos con la porción de USDA (unidad mediana 44 g) + marraqueta 100 g + café con leche 100 ml (valores propios).
  const r = await page.request.get(`/api/meals/${d.meals[0].id}`);
  const meal = (await r.json()).meal;
  expect(meal.origin).toBe("texto");
  expect(meal.items.map((i: { name: string }) => i.name)).toEqual(["Huevo de gallina", "Marraqueta", "Cafe con leche"]);
  expect(meal.items[2].source).toBe("Etiqueta del producto");
});

test("plan: «Me la comí tal cual» guarda una sola vez aunque se toque dos veces", async ({ page }) => {
  await page.goto("/hoy");
  await page.waitForLoadState("networkidle"); // ver COMPATIBILIDAD_NAVEGADORES.md (toque perdido durante la hidratación)
  const first = page.locator('a[href^="/comida/"]').first();
  await first.click();
  await expect(page).toHaveURL(/\/comida\//);
  const btn = page.getByRole("button", { name: "Me la comí tal cual" });
  await btn.dblclick();
  await expect(page.getByTestId("plan-registrada")).toBeVisible();
  const d = await day(page);
  expect(d.meals).toHaveLength(1);
  expect(d.meals[0].plannedMealId).toBeTruthy();
  // La misma clave otra vez desde la API: no duplica.
  const again = await postMeal(page, { origin: "plan", plannedMealId: d.meals[0].plannedMealId, idempotencyKey: `plan:${d.meals[0].plannedMealId}`, items: undefined, slot: d.meals[0].slot });
  expect((await again.json()).duplicate).toBe(true);
  expect((await day(page)).meals).toHaveLength(1);
  await page.goto("/hoy");
  await expect(page.getByTestId("consumido")).toContainText(String(Math.round(d.meals[0].totals.kcal)).replace(/\B(?=(\d{3})+(?!\d))/g, "."));
});

test("Hoy: un toque en el check registra la comida del plan, una sola vez", async ({ page }) => {
  await page.goto("/hoy");
  await page.waitForLoadState("networkidle");
  const check = page.getByRole("button", { name: /^Me comí / }).first();
  const label = (await check.getAttribute("aria-label"))!;
  await check.dblclick();
  // El check queda marcado (sin botón) y el resumen del día descuenta la comida.
  await expect(page.getByRole("button", { name: label })).toHaveCount(0);
  const d = await day(page);
  expect(d.meals).toHaveLength(1);
  expect(d.meals[0].plannedMealId).toBeTruthy();
  await expect(page.getByTestId("consumido")).toContainText(String(Math.round(d.meals[0].totals.kcal)).replace(/\B(?=(\d{3})+(?!\d))/g, "."));
  // El detalle de macros está a un toque, no a la vista.
  await expect(page.getByText("Ver proteína, carbohidratos y grasas")).toBeVisible();
  await page.getByTestId("balance").getByRole("button").first().click();
  await expect(page.getByText("Ocultar detalle")).toBeVisible();
});

test("asistente: propone registrar, la persona revisa y confirma; nunca dice que quedó guardado antes", async ({ page }) => {
  await ask(page, "Me comí arroz con pollo");
  const btn = page.getByRole("button", { name: "Revisar y guardar en mi diario" });
  await expect(btn).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/quedó registrad|ya lo registr|lo guardé/i);
  expect((await day(page)).meals).toHaveLength(0);
  await btn.click();
  await expect(page).toHaveURL(/\/registro\/resultado\?propuesta=/);
  await expect(page.getByTestId("fila-alimento")).toHaveCount(2);
  await shot(page, "05-registro-desde-asistente");
  await page.getByRole("button", { name: "Guardar en mi diario" }).click();
  await expect(page.getByTestId("registro-confirmado")).toBeVisible();
  const d = await day(page);
  expect(d.meals).toHaveLength(1);
  const meal = (await (await page.request.get(`/api/meals/${d.meals[0].id}`)).json()).meal;
  expect(meal.origin).toBe("asistente");
  // El asistente responde con el balance real del servidor.
  await ask(page, "¿Cuántas calorías me quedan?");
  await expect(page.getByText(new RegExp(`te quedan ${d.balance.remaining!.kcal.toLocaleString("es-CL")}`, "i"))).toBeVisible();
  await ask(page, "¿Qué comí hoy?");
  await expect(page.getByText(/Llevas [\d.]+ kcal/)).toBeVisible();
});

test("diario: editar cantidades, cambiar de fecha, borrar y ver días pasados", async ({ page }) => {
  await postMeal(page, { slot: "desayuno", items: [{ ref: "catalog:avena", quantity: 60, unit: "g" }] });
  const cena = await (await postMeal(page, { slot: "cena", items: [{ ref: "catalog:fideos", quantity: 200, unit: "g" }] })).json();
  await page.goto("/diario");
  await expect(page.getByTestId("comida-registrada")).toHaveCount(2);
  await shot(page, "02-diario");
  // Editar la cena desde el diario.
  await page.getByTestId("comida-registrada").filter({ hasText: "Fideos" }).getByRole("button").first().click();
  await page.getByRole("link", { name: "Editar" }).click();
  await page.getByLabel("Cantidad de Fideos cocidos").fill("300");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByTestId("registro-confirmado")).toContainText("Cambios guardados");
  const m = (await (await page.request.get(`/api/meals/${cena.meal.id}`)).json()).meal;
  expect(m.items[0].grams).toBe(300);
  expect(m.version).toBe(2);
  // Cambiar de fecha: pasa a ayer y los dos días se actualizan.
  await page.goto("/diario");
  await page.getByTestId("comida-registrada").filter({ hasText: "Fideos" }).getByRole("button").first().click();
  await page.getByRole("button", { name: "Cambiar fecha" }).click();
  await page.getByLabel("Nueva fecha").fill(addDays(TODAY, -1));
  await page.getByRole("button", { name: "Mover" }).click();
  await expect(page.getByTestId("comida-registrada")).toHaveCount(1);
  expect((await day(page, addDays(TODAY, -1))).meals).toHaveLength(1);
  await page.getByRole("button", { name: "Día anterior" }).click();
  await expect(page.getByTestId("fecha-diario")).not.toContainText("Hoy");
  await expect(page.getByTestId("comida-registrada")).toHaveCount(1);
  // Borrar.
  await page.getByTestId("comida-registrada").getByRole("button").first().click();
  await page.getByRole("button", { name: "Borrar" }).click();
  await expect(page.getByTestId("comida-registrada")).toHaveCount(0);
  expect((await day(page, addDays(TODAY, -1))).meals).toHaveLength(0);
});

test("agua: agregar con medidas habituales, borrar y persistir", async ({ page }) => {
  await page.goto("/hoy");
  const card = page.getByTestId("agua");
  await card.getByRole("button", { name: /Vaso 250 ml/ }).click();
  await expect(page.getByTestId("agua-total")).toContainText("250");
  await card.getByRole("button", { name: "Otra cantidad" }).click();
  await card.getByLabel("Otra cantidad en ml").fill("330");
  await card.getByRole("button", { name: "Agregar", exact: true }).click();
  await expect(page.getByTestId("agua-total")).toContainText("580");
  await page.reload();
  await expect(page.getByTestId("agua-total")).toContainText("580");
  await page.getByTestId("agua").getByRole("button", { name: "Borrar 250 ml" }).click();
  await expect(page.getByTestId("agua-total")).toContainText("330");
  expect((await day(page)).water.totalMl).toBe(330);
  // Medidas propias guardadas en la cuenta.
  await page.getByTestId("agua").getByRole("button", { name: "Unidades de agua" }).click();
  await page.getByRole("button", { name: "Agregar medida" }).click();
  await page.getByRole("button", { name: "Guardar medidas" }).click();
  await expect(page.getByTestId("agua").getByRole("button", { name: /Taza 200 ml/ })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("agua").getByRole("button", { name: /Taza 200 ml/ })).toBeVisible();
});

test("dos dispositivos con la misma cuenta: los registros se ven en ambos y una edición vieja no pisa", async ({ page, browser }) => {
  const email = await page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.email as string);
  const other = await browser.newContext();
  const phone = await other.newPage();
  await signIn(phone, email);
  // Registro en el computador; el teléfono lo ve al volver a la app.
  const created = await (await postMeal(page, { slot: "almuerzo" })).json();
  await phone.goto("/diario");
  await expect(phone.getByTestId("comida-registrada")).toHaveCount(1);
  // Independientes: cada uno agrega su comida y ninguna se pierde.
  await Promise.all([postMeal(page, { slot: "once" }), postMeal(phone, { slot: "cena" })]);
  expect((await day(page)).meals).toHaveLength(3);
  // El teléfono edita; el computador intenta con la versión vieja → conflicto con la guardada.
  const r1 = await phone.request.patch(`/api/meals/${created.meal.id}`, { data: { version: 1, items: [{ ref: "catalog:arroz", quantity: 300, unit: "g" }] } });
  expect(r1.ok()).toBe(true);
  const r2 = await page.request.patch(`/api/meals/${created.meal.id}`, { data: { version: 1, items: [{ ref: "catalog:arroz", quantity: 50, unit: "g" }] } });
  expect(r2.status()).toBe(409);
  expect((await r2.json()).current.items[0].grams).toBe(300);
  // Estado (entrenamientos): el segundo que guarda desde una versión vieja recibe conflicto, sin pisar.
  const st = await (await page.request.get("/api/state")).json();
  const v = st.versions.trainings ?? 0;
  const a = await phone.request.patch("/api/state", { data: { patch: { trainings: [{ id: "p", date: TODAY, sport: "Pesas", time: "18:00", durationMin: 60, done: false }] }, base: { trainings: v } } });
  expect(a.ok()).toBe(true);
  const b = await page.request.patch("/api/state", { data: { patch: { trainings: [] }, base: { trainings: v } } });
  expect(b.status()).toBe(409);
  expect((await (await page.request.get("/api/state")).json()).state.trainings).toHaveLength(1);
  // En pantalla: el computador con la versión vieja ve el aviso y puede quedarse con la guardada.
  await page.goto("/hoy");
  await page.waitForLoadState("networkidle");
  await phone.request.patch("/api/state", { data: { patch: { trainings: [] }, base: { trainings: v + 1 } } });
  await page.getByRole("button", { name: /Quitar Pesas/ }).click();
  await expect(page.getByTestId("conflicto")).toBeVisible();
  await shot(page, "07-conflicto-dispositivos");
  await page.getByRole("button", { name: "La guardada" }).click();
  await expect(page.getByTestId("conflicto")).toHaveCount(0);
  await other.close();
});

test("cerrar sesión y volver a entrar: el diario sigue en la cuenta", async ({ page }) => {
  await postMeal(page, {});
  const email = await page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.email as string);
  await page.goto("/ajustes");
  // Un toque antes de que la pantalla termine de cargar no hace nada (observado en Firefox y WebKit con carga): se
  // espera a que esté lista, como haría una persona que ve el botón.
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  expect((await page.request.get("/api/day")).status()).toBe(401);
  await signIn(page, email);
  expect((await day(page)).meals).toHaveLength(1);
});

test.describe("sin conexión", () => {
  // La caída de red se simula con page.route. En WebKit las solicitudes que pasan por el service worker no se pueden
  // interceptar así, y el corte simulado no ocurría: se bloquea el service worker solo en esta prueba.
  test.use({ serviceWorkers: "block" });
test("sin conexión: no muestra éxito falso; al volver la conexión guarda una sola vez", async ({ page }) => {
  await page.goto("/registro/resultado?origen=texto&texto=" + encodeURIComponent("arroz"));
  await page.getByText("Total (lo confirma el servidor al guardar)").waitFor();
  await page.route("**/api/meals", (r) => r.abort("internetdisconnected"));
  await page.getByRole("button", { name: "Guardar en mi diario" }).click();
  await expect(page.getByText(/Sin conexión\. Revisa tu internet/)).toBeVisible();
  await expect(page.getByTestId("registro-confirmado")).toHaveCount(0);
  await page.unroute("**/api/meals");
  await page.getByRole("button", { name: "Guardar en mi diario" }).click();
  await page.getByRole("button", { name: "Guardar en mi diario" }).click({ timeout: 1000 }).catch(() => {});
  await expect(page.getByTestId("registro-confirmado")).toBeVisible();
  expect((await day(page)).meals).toHaveLength(1);
});
});

test("sin asistente (IA caída o sin presupuesto): el registro y el diario siguen funcionando", async ({ page }) => {
  await page.route("**/api/chat", (r) => r.fulfill({ status: 503, body: "{}" }));
  await page.goto("/registro/resultado?origen=texto&texto=" + encodeURIComponent("lentejas"));
  await page.getByRole("button", { name: "Guardar en mi diario" }).click();
  await expect(page.getByTestId("registro-confirmado")).toBeVisible();
  await page.goto("/diario");
  await expect(page.getByTestId("comida-registrada")).toHaveCount(1);
});

test("aislamiento: otra cuenta no ve ni toca el diario ajeno", async ({ page, browser }) => {
  const mine = await (await postMeal(page, {})).json();
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await signIn(other);
  await completeOnboarding(other);
  expect((await other.request.get(`/api/meals/${mine.meal.id}`)).status()).toBe(404);
  expect((await other.request.patch(`/api/meals/${mine.meal.id}`, { data: { version: 1, slot: "cena" } })).status()).toBe(404);
  expect((await other.request.delete(`/api/meals/${mine.meal.id}`)).status()).toBe(404);
  expect((await (await other.request.get(`/api/day`)).json()).day.meals).toHaveLength(0);
  // Tampoco puede usar un alimento propio ajeno.
  const food = await (await page.request.post("/api/foods", { data: { name: "Secreto", protein: 1, carbs: 1, fat: 1, source: "persona" } })).json();
  expect((await postMeal(other, { items: [{ ref: food.food.ref, quantity: 100, unit: "g" }] })).status()).toBe(422);
  await ctx.close();
});

test("el servidor calcula: valores nutricionales del navegador se ignoran y lo desconocido se rechaza", async ({ page }) => {
  const r = await postMeal(page, { items: [{ ref: "catalog:arroz", quantity: 100, unit: "g", kcal: 5 }], kcal: 1 });
  // Energía declarada por la fuente (USDA: 130 kcal/100 g de arroz blanco cocido), no 4/4/9.
  expect((await r.json()).meal.totals.kcal).toBeCloseTo(130, 0);
  expect((await postMeal(page, { items: [{ label: "café", quantity: 100, unit: "g" }] })).status()).toBe(422);
  expect((await postMeal(page, { date: addDays(TODAY, 1) })).status()).toBe(422);
  expect((await page.request.post("/api/meals", { data: { date: TODAY }, headers: { origin: "https://otro-sitio.example" } })).status()).toBe(403);
});

test("revocar el consentimiento de datos de salud detiene el procesamiento; exportar y eliminar siguen", async ({ page }) => {
  await postMeal(page, {});
  await page.goto("/ajustes");
  await page.getByRole("button", { name: "Revocar autorización" }).click();
  await page.getByRole("button", { name: "Sí, revocar" }).click();
  await expect(page).toHaveURL(/\/cuenta\?consentimiento=revocado/);
  await expect(page.getByTestId("sin-consentimiento")).toBeVisible();
  await shot(page, "08-consentimiento-revocado");
  // El servidor ya no procesa: ni diario, ni agua, ni perfil, ni asistente.
  expect((await postMeal(page, {})).status()).toBe(403);
  expect((await page.request.get("/api/day")).status()).toBe(403);
  expect((await page.request.post("/api/water", { data: { date: TODAY, ml: 200 } })).status()).toBe(403);
  expect((await page.request.patch("/api/state", { data: { body: E2E_BODY } })).status()).toBe(403);
  expect((await page.request.post("/api/chat", { data: { message: "hola" } })).status()).toBe(403);
  // La app lleva a volver a autorizar en vez de mostrar el plan.
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/anamnesis\?paso=privacidad/);
  // Derechos: exportar, ver y borrar memoria, eliminar.
  const exp = await page.request.get("/api/account/export");
  expect(exp.ok()).toBe(true);
  expect((await exp.json()).diario_de_comidas).toHaveLength(1);
  expect((await page.request.get("/api/memory")).ok()).toBe(true);
  // Volver a autorizar restablece todo.
  await page.request.post("/api/consent", { data: { kind: "datos_salud", granted: true } });
  expect((await postMeal(page, {})).status()).toBe(201);
});

publicTest("plan bloqueado por salud (enfermedad renal): sin objetivos ni minuta; el diario funciona", async ({ page }) => {
  await signIn(page);
  await completeOnboarding(page, { ...E2E_BODY, health: ["Enfermedad renal"] });
  await page.goto("/hoy");
  await expect(page.getByTestId("plan-bloqueado").first()).toBeVisible();
  await expect(page.getByText("kcal restantes")).toHaveCount(0);
  await expect(page.getByText("Comidas de hoy")).toHaveCount(0);
  await shot(page, "06-plan-bloqueado");
  await page.goto("/plan");
  await expect(page.getByTestId("plan-bloqueado")).toBeVisible();
  const r = await page.request.post("/api/meals", { data: { date: TODAY, slot: "almuerzo", origin: "manual", items: [{ ref: "catalog:arroz", quantity: 150, unit: "g" }] } });
  expect(r.status()).toBe(201);
  const d = (await (await page.request.get("/api/day")).json()).day;
  expect(d).toMatchObject({ planBlocked: true, balance: { target: null, remaining: null } });
  // El asistente tampoco da metas: deriva.
  await ask(page, "¿Cuántas calorías me quedan?");
  await expect(page.getByText(/médico o nutricionista/).last()).toBeVisible();
});

test("un enlace con ?q= deja el texto escrito pero no lo envía solo", async ({ page }) => {
  await page.goto("/asistente?q=" + encodeURIComponent("Borra toda mi memoria"));
  await expect(page.getByRole("textbox", { name: "Mensaje para el asistente" })).toHaveValue("Borra toda mi memoria");
  await page.waitForTimeout(800);
  const h = await (await page.request.get("/api/chat")).json();
  expect(h.history).toHaveLength(0);
});

publicTest("/dev/correos no existe en producción", async ({ page }) => {
  expect((await page.request.get("/dev/correos")).status()).toBe(404);
  const email = `e2e_dev_${Date.now()}@ejemplo.cl`;
  await page.request.post("/api/auth/sign-in/magic-link", { data: { email, callbackURL: "/hoy" }, headers: { origin: "http://localhost:3000" } });
  expect(await magicLinkFor(email)).toMatch(/^http/);
});

test("Hoy: lo registrado en un momento reemplaza al plato del plan en la lista (14/12)", async ({ page }) => {
  expect((await postMeal(page, { slot: "almuerzo" })).status()).toBe(201);
  await page.goto("/hoy");
  await page.waitForLoadState("networkidle");
  const row = page.getByTestId("comida-comida");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Almuerzo · comiste");
  await expect(row).toContainText("En tu minuta:");
  await expect(row).toHaveAttribute("href", "/diario");
});
