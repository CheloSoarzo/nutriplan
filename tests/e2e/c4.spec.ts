// Fase C4: «Comamos juntos» con 2 y con 4 adultos, cada uno con su cuenta. Recorrido de aceptación (crear grupo,
// invitar, aceptar, permisos, minuta compartida con porciones individuales, PDF familiares, compras consolidadas,
// despensa compartida, meal prep, cambios como propuestas, registro individual, revocar, salir) y aislamiento.
// Sin Gemini. Capturas y PDF de ejemplo en test-results/fase-c4.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Browser, Page } from "@playwright/test";
import { completeOnboarding, E2E_BODY, expect, magicLinkFor, signIn, signInAdmin, test } from "./fixtures";
import { addDays, localDate } from "../../src/core/dates";

const TODAY = localDate();
const DIR = "test-results/fase-c4";
mkdirSync(DIR, { recursive: true });
const shot = (page: Page, name: string, full = true) => page.screenshot({ path: `${DIR}/${name}.png`, fullPage: full });
const BETO = { ...E2E_BODY, name: "Beto", heightCm: 182, weightKg: 90, goal: "Bajar grasa" as const, allergies: "gluten", sports: [] };
const CARO = { ...E2E_BODY, name: "Caro", sex: "femenino" as const, heightCm: 160, weightKg: 55, restrictions: ["Vegetariano"], sports: [] };
const DANI = { ...E2E_BODY, name: "Dani", heightCm: 175, weightKg: 72, allergies: "maní", goal: "Ganar músculo" as const };

async function person(browser: Browser, body = E2E_BODY) {
  const ctx = await browser.newContext({ locale: "es-CL", viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const email = await signIn(page);
  await completeOnboarding(page, body);
  return { ctx, page, email };
}
async function meId(page: Page) {
  return page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.id as string);
}
async function hh(page: Page) {
  const r = await page.request.get("/api/household");
  expect(r.ok()).toBe(true);
  return (await r.json()).household as null | { id: string; name: string; members: { userId: string; displayName: string; consented: boolean; me: boolean }[]; me: { version: number; consented: boolean } };
}

test("pareja: recorrido completo de aceptación con dos cuentas independientes", async ({ page, browser }) => {
  test.setTimeout(240_000);
  // 1–3. Dos cuentas con perfiles y objetivos distintos (Ana = fixture; Beto con alergia al gluten).
  const beto = await person(browser, BETO);
  const anaId = await meId(page);
  const betoId = await meId(beto.page);

  // 4. Ana crea el grupo desde la pantalla, con consentimiento explícito.
  await page.goto("/plan");
  await page.getByTestId("enlace-juntos").click();
  await expect(page).toHaveURL(/\/juntos$/);
  await shot(page, "01-juntos-sin-grupo");
  await page.getByTestId("grupo-nombre").fill("Casa de prueba");
  await page.getByTestId("grupo-mi-nombre").fill("Ana");
  await page.getByTestId("grupo-consentimiento").check();
  await page.getByTestId("grupo-crear").click();
  await expect(page.getByTestId("integrante")).toHaveCount(1);

  // 5. Invitación por enlace: se muestra una sola vez.
  await page.getByTestId("invitar-enlace").click();
  await page.getByTestId("invitar-crear").click();
  const url = (await page.getByTestId("invitacion-secreto").textContent())!.trim();
  expect(url).toMatch(/\/juntos\/unirse#t=[A-Za-z0-9_-]{43}$/);
  await shot(page, "02-invitacion-creada");

  // 6. Beto abre el enlace: ve solo lo necesario para decidir, elige su nombre, autoriza y acepta.
  await beto.page.goto(url.replace(/^https?:\/\/[^/]+/, ""));
  await expect(beto.page.getByTestId("vista-invitacion")).toContainText("Casa de prueba");
  await expect(beto.page.getByTestId("vista-invitacion")).not.toContainText("@");
  expect(beto.page.url()).not.toContain("#t="); // el token sale de la barra de direcciones
  await beto.page.getByTestId("unirse-nombre").fill("Beto");
  await beto.page.getByTestId("grupo-consentimiento").check();
  await shot(beto.page, "03-invitacion-vista-previa");
  await beto.page.getByTestId("unirse-aceptar").click();
  await expect(beto.page).toHaveURL(/\/juntos$/);
  await expect(beto.page.getByTestId("integrante")).toHaveCount(2);
  // El mismo enlace ya no sirve.
  const reuse = await (await browser.newContext()).newPage();
  await signIn(reuse);
  await completeOnboarding(reuse);
  const again = await reuse.request.post("/api/household/join", { data: { token: url.split("#t=")[1], displayName: "X", consent: true } });
  expect(again.status()).toBe(410);

  // 7. Permisos: quien administra ve los controles; el integrante no ve invitaciones ni controles de otros.
  await page.reload();
  await expect(page.getByTestId("integrante")).toHaveCount(2);
  await shot(page, "04-grupo-pareja");
  await expect(beto.page.getByTestId("invitar-crear")).toHaveCount(0);
  const betoView = await hh(beto.page);
  expect(JSON.stringify(betoView)).not.toMatch(/weightKg|birthDate|allerg|@ejemplo/);

  // 8. Minuta compartida (almuerzo y cena, semana) desde la pantalla.
  await page.goto("/juntos/minuta");
  await page.getByTestId("grupo-periodo-semana").click();
  await page.getByTestId("grupo-generar").click();
  await expect(page).toHaveURL(/\/juntos\/minuta\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const planId = page.url().split("/").pop()!;
  await expect(page.getByTestId("comida-grupo").first()).toBeVisible();
  await shot(page, "05-modo-pareja-minuta");

  // 9. Porciones individuales: cada uno ve la suya; la del otro es privada por defecto.
  await expect(page.getByTestId("mi-porcion").first()).toBeVisible();
  await expect(page.getByText(/porción es privada/).first()).toBeVisible();
  const anaPlan = await (await page.request.get(`/api/household/plans/${planId}`)).json();
  const betoPlan = await (await beto.page.request.get(`/api/household/plans/${planId}`)).json();
  const kcalOf = (p: { days: { meals: { mine: { totals: { kcal: number } } | null; others: unknown[] }[] }[] }) =>
    p.days.flatMap((d) => d.meals).reduce((a, m) => a + (m.mine?.totals.kcal ?? 0), 0);
  expect(kcalOf(betoPlan)).not.toBeCloseTo(kcalOf(anaPlan), -1);
  expect(anaPlan.days.flatMap((d: { meals: { others: unknown[] }[] }) => d.meals).every((m: { others: unknown[] }) => m.others.length === 0)).toBe(true);
  // La porción de Beto nunca trae alimentos con gluten (alergia estricta).
  // Se revisa contra los alérgenos declarados del catálogo: nada con gluten (ni «puede contener») ni sin información.
  const catalog = JSON.parse(readFileSync("db/catalog/catalogo.json", "utf8")) as { foods: { id: string; allergens?: { contains?: string[]; mayContain?: string[]; info?: string } }[] };
  const byId = new Map(catalog.foods.map((f) => [f.id, f]));
  for (const m of betoPlan.days.flatMap((d: { meals: { mine: { items: { foodId: string; name: string }[] } | null }[] }) => d.meals))
    for (const i of m.mine?.items ?? []) {
      const a = byId.get(i.foodId)?.allergens;
      expect(a, i.name).toBeTruthy();
      expect([...(a!.contains ?? []), ...(a!.mayContain ?? [])], i.name).not.toContain("gluten");
    }

  // 10. PDF familiares (sin Gemini): detallado, refrigerador, compras y meal prep.
  for (const [f, name] of [["a", "minuta-familiar-detallada"], ["b", "minuta-familiar-refrigerador"], ["c", "lista-compras-grupo"], ["e", "meal-prep-grupo"]] as const) {
    const r = await page.request.get(`/api/household/plans/${planId}/pdf?formato=${f}`);
    expect(r.status(), f).toBe(200);
    expect(r.headers()["content-type"]).toContain("application/pdf");
    const buf = await r.body();
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    writeFileSync(`${DIR}/${name}.pdf`, buf);
  }
  // Otra cuenta (fuera del grupo) no puede descargar la minuta del grupo.
  expect((await reuse.request.get(`/api/household/plans/${planId}/pdf?formato=a`)).status()).toBe(404);

  // 11. Compras consolidadas: se marca un producto y Beto ve quién lo cambió.
  await page.goto(`/juntos/compras?plan=${planId}`);
  await expect(page.getByTestId("item-compra-grupo").first()).toBeVisible();
  await page.getByTestId("item-compra-grupo").first().getByRole("checkbox").click();
  await expect(page.getByTestId("item-compra-grupo").first().getByRole("checkbox")).toHaveAttribute("aria-checked", "true");
  await shot(page, "06-compras-compartidas");
  const bShop = await (await beto.page.request.get(`/api/household/shopping?plan=${planId}`)).json();
  expect(bShop.items.find((i: { checked: boolean }) => i.checked)?.updatedBy).toBe("Ana");

  // 12. Despensa compartida: Ana agrega; Beto lo ve y registra un uso; nunca queda en negativo.
  await page.goto("/juntos/despensa");
  await page.getByTestId("despensa-grupo-nombre").fill("Arroz");
  await page.locator("input[placeholder='Cantidad']").fill("1000");
  await page.getByTestId("despensa-grupo-agregar").click();
  await expect(page.getByTestId("item-despensa-grupo")).toHaveCount(1);
  const pan = await (await beto.page.request.get("/api/household/pantry")).json();
  const rice = pan.items[0];
  const mv = await beto.page.request.post(`/api/household/pantry/${rice.id}/move`, { data: { reason: "consumo", amount: 1500, idempotencyKey: "e2e-c4-mv-0001" } });
  expect(mv.status()).toBe(409);
  const mv2 = await beto.page.request.post(`/api/household/pantry/${rice.id}/move`, { data: { reason: "consumo", amount: 300, idempotencyKey: "e2e-c4-mv-0002" } });
  expect(mv2.ok()).toBe(true);
  await page.reload();
  await expect(page.getByTestId("movimientos-despensa")).toContainText("Beto");
  await shot(page, "07-despensa-compartida");
  // La despensa personal sigue separada.
  expect((await (await page.request.get("/api/pantry")).json()).items).toEqual([]);

  // 13. Meal prep del grupo.
  await page.goto(`/juntos/minuta/${planId}`);
  await page.getByTestId("meal-prep-grupo").click();
  await expect(page.getByTestId("meal-prep-resultado")).toBeVisible();

  // 14. Cambio de una comida: se revisa el efecto antes de guardar y queda como propuesta.
  await page.getByTestId("grupo-afuera").first().click();
  await page.getByTestId("afuera-lugar").fill("sushi");
  await page.getByTestId("afuera-revisar").click();
  const dialog = page.getByRole("dialog", { name: "Revisa el cambio" });
  await expect(dialog.getByTestId("efecto-grupo")).toBeVisible();
  await shot(page, "08-cambio-revisar", false);
  await dialog.getByTestId("confirmar-cambio-grupo").click();
  await expect(page.getByText("Propuesta guardada")).toBeVisible();

  // 15. Momento FUN juntos (si hay un plato compatible con los dos).
  const cur = await (await page.request.get(`/api/household/plans/${planId}`)).json();
  const dinner = cur.days.flatMap((d: { meals: { key: string; slot: string; mode: string }[] }) => d.meals).find((m: { slot: string; mode: string }) => m.slot === "cena" && m.mode !== "afuera");
  const fun = await (await page.request.get(`/api/household/plans/${planId}/options?comida=${encodeURIComponent(dinner.key)}&fun=1`)).json();
  if (fun.options.length) {
    const r = await page.request.patch(`/api/household/plans/${planId}`, { data: { op: "fun", key: dinner.key, recipeId: fun.options[0].recipeId, baseVersion: cur.version, opKey: "e2e-c4-fun-0001" } });
    expect(r.ok()).toBe(true);
  }

  // 16. Nada llega a la minuta personal de Beto hasta que acepta; al aceptar, solo con SU porción.
  const before = await (await beto.page.request.get(`/api/plans?desde=${TODAY}&hasta=${addDays(TODAY, 6)}`)).json();
  expect(before.days.flatMap((d: { meals: { shared?: unknown }[] }) => d.meals).some((m: { shared?: unknown }) => m.shared)).toBe(false);
  await beto.page.goto(`/juntos/minuta/${planId}`);
  await expect(beto.page.getByTestId("responder-propuesta")).toBeVisible();
  await shot(beto.page, "09-propuesta-por-aceptar");
  await beto.page.getByTestId("aceptar-propuesta").click();
  await expect(beto.page.getByText(/quedaron en tu minuta personal|quedó en tu minuta personal/)).toBeVisible({ timeout: 30_000 });
  const after = await (await beto.page.request.get(`/api/plans?desde=${TODAY}&hasta=${addDays(TODAY, 6)}`)).json();
  const shared = after.days.flatMap((d: { meals: { shared?: unknown }[] }) => d.meals).filter((m: { shared?: unknown }) => m.shared);
  expect(shared.length).toBeGreaterThan(0);
  // Ana no aceptó: su minuta personal no cambió.
  const anaPersonal = await (await page.request.get(`/api/plans?desde=${TODAY}&hasta=${addDays(TODAY, 6)}`)).json();
  expect(anaPersonal.days.flatMap((d: { meals: { shared?: unknown }[] }) => d.meals).some((m: { shared?: unknown }) => m.shared)).toBe(false);

  // 17. Registro individual y balances independientes: Beto registra; el diario de Ana no cambia.
  const meal = await beto.page.request.post("/api/meals", { data: { date: TODAY, slot: "almuerzo", origin: "manual", items: [{ ref: "catalog:arroz", quantity: 150, unit: "g" }] } });
  expect(meal.status()).toBe(201);
  expect((await (await page.request.get(`/api/meals?desde=${TODAY}&hasta=${TODAY}`)).json()).meals).toEqual([]);

  // 18. Otro dispositivo de Ana recupera el grupo desde el servidor.
  const other = await browser.newContext({ locale: "es-CL" });
  const phone = await other.newPage();
  await signIn(phone, (await page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.email)) as string);
  await phone.goto("/juntos");
  await expect(phone.getByTestId("integrante")).toHaveCount(2);
  await other.close();

  // 19. Beto revoca su consentimiento: la propuesta vigente queda sin efecto al instante; su diario no cambia.
  await beto.page.goto("/juntos");
  await beto.page.getByTestId("privacidad-consentimiento").click();
  await expect(beto.page.getByText(/Consentimiento revocado/)).toBeVisible();
  const inv = await (await page.request.get(`/api/household/plans/${planId}`)).json();
  expect(inv.versionStatus).toBe("invalidada");
  expect((await (await beto.page.request.get(`/api/meals?desde=${TODAY}&hasta=${TODAY}`)).json()).meals).toHaveLength(1);

  // 20. Beto sale del grupo y sigue con su cuenta individual intacta.
  await beto.page.getByTestId("grupo-salir").click();
  await beto.page.getByTestId("grupo-salir-si").click();
  await expect(beto.page.getByTestId("grupo-crear")).toBeVisible();
  expect((await beto.page.request.get(`/api/household/plans/${planId}`)).status()).toBe(404);
  expect((await beto.page.request.get(`/api/plans?desde=${TODAY}&hasta=${addDays(TODAY, 6)}`)).ok()).toBe(true);
  await page.goto("/juntos");
  await expect(page.getByTestId("integrante")).toHaveCount(1);
  expect(anaId).not.toBe(betoId);
  await beto.ctx.close();
});

test("familia de 4: modalidad Familia, invitaciones por correo y código, aislamiento entre grupos", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await page.goto("/juntos");
  await page.getByTestId("grupo-nombre").fill("Familia prueba");
  await page.getByTestId("grupo-mi-nombre").fill("Mamá");
  await page.getByTestId("modalidad-familia").click();
  await page.getByTestId("grupo-consentimiento").check();
  await page.getByTestId("grupo-crear").click();
  await expect(page.getByTestId("integrante")).toHaveCount(1);

  const [b, c, d] = await Promise.all([person(browser, BETO), person(browser, CARO), person(browser, DANI)]);
  // Correo: atado a esa identidad (otra cuenta no puede aceptarlo).
  await page.getByTestId("invitar-correo").click();
  await page.getByTestId("invitar-email").fill(b.email);
  await page.getByTestId("invitar-crear").click();
  await expect(page.getByTestId("invitacion-creada")).toContainText(b.email);
  const mailUrl = await magicLinkFor(b.email, "invitacion");
  const token = mailUrl.split("#t=")[1];
  expect((await c.page.request.post("/api/household/join", { data: { token, displayName: "Caro", consent: true } })).status()).toBe(403);
  expect((await b.page.request.post("/api/household/join", { data: { token, displayName: "Papá", consent: true } })).ok()).toBe(true);
  // Código para Caro y enlace para Dani.
  const code = (await (await page.request.post("/api/household/invites", { data: { channel: "codigo" } })).json()).code as string;
  await c.page.goto("/juntos/unirse");
  await c.page.getByTestId("codigo-invitacion").fill(code);
  await c.page.getByTestId("codigo-revisar").click();
  await c.page.getByTestId("unirse-nombre").fill("Caro");
  await c.page.getByTestId("grupo-consentimiento").check();
  await c.page.getByTestId("unirse-aceptar").click();
  await expect(c.page).toHaveURL(/\/juntos$/);
  const link = (await (await page.request.post("/api/household/invites", { data: { channel: "enlace" } })).json()).url as string;
  expect((await d.page.request.post("/api/household/join", { data: { token: link.split("#t=")[1], displayName: "Dani", consent: true } })).ok()).toBe(true);
  await page.reload();
  await expect(page.getByTestId("integrante")).toHaveCount(4);
  // Grupo completo: no se puede invitar más.
  expect((await page.request.post("/api/household/invites", { data: { channel: "enlace" } })).status()).toBe(409);
  // No se puede bajar a Pareja con 4 personas (nadie sale automáticamente).
  expect((await page.request.post("/api/household/tier", { data: { tier: "duo" } })).status()).toBe(409);
  await shot(page, "10-modo-familia");

  // Minuta de la familia (4 adultos, restricciones distintas) y PDF.
  const gen = await page.request.post("/api/household/plans", { data: { period: "semana", start: TODAY, sharing: { default: { almuerzo: [], cena: [] } } } });
  expect(gen.status()).toBe(422); // sin participantes no hay minuta
  const ids = (await hh(page))!.members.map((m) => m.userId);
  const ok = await page.request.post("/api/household/plans", { data: { period: "semana", start: TODAY, sharing: { default: { almuerzo: ids, cena: ids } }, idempotencyKey: "e2e-c4-fam-0001" } });
  expect(ok.status()).toBe(201);
  const plan = (await ok.json()).plan;
  await page.goto(`/juntos/minuta/${plan.id}`);
  await expect(page.getByTestId("comida-grupo").first()).toBeVisible();
  await shot(page, "11-modo-familia-minuta");
  await page.goto(`/juntos/compras?plan=${plan.id}`);
  await expect(page.getByTestId("item-compra-grupo").first()).toBeVisible();
  await shot(page, "12-compras-familia");

  // Aislamiento: una persona de otro grupo no ve nada de este cambiando ids.
  const outsider = await person(browser, CARO);
  await outsider.page.request.post("/api/household", { data: { name: "Otro grupo", displayName: "Yo", consent: true } });
  for (const path of [`/api/household/plans/${plan.id}`, `/api/household/plans/${plan.id}/pdf?formato=a`, `/api/household/shopping?plan=${plan.id}`]) {
    const r = await outsider.page.request.get(path);
    expect([200, 404]).toContain(r.status());
    if (r.status() === 200) expect(JSON.stringify(await r.json())).not.toContain(plan.id);
  }
  const theirPlans = await (await outsider.page.request.get("/api/household/plans")).json();
  expect(theirPlans.plans).toEqual([]);
  // Asistente: pedido del grupo, sin IA.
  const chat = await d.page.request.post("/api/chat", { data: { message: "Haz una lista de compras para los dos" } });
  if (chat.ok()) expect(JSON.stringify(await chat.json())).toContain("/juntos/compras");
  for (const x of [b, c, d, outsider]) await x.ctx.close();
});

test("panel de administración: paginación y filtros reales", async ({ page }) => {
  await signInAdmin(page, "panel");
  await page.goto("/ajustes/cuentas");
  await expect(page.getByTestId("admin-totales")).toBeVisible();
  await expect(page.getByTestId("admin-cuenta").first()).toBeVisible();
  await expect(page.getByTestId("admin-auditoria")).toBeVisible();
  await page.getByRole("combobox", { name: "Estado" }).selectOption("con_acceso");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(page).toHaveURL(/state=con_acceso/);
  await shot(page, "13-panel-admin");
  await page.goto("/ajustes/cuentas/comercial");
  await expect(page.getByTestId("modalidades")).toContainText("7.990");
  await shot(page, "14-modalidades");
});
