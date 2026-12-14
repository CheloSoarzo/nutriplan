// Fase C1: catálogo y preferencias. Cada prueba usa su propia cuenta contra PostgreSQL.
// Las capturas van a test-results/fase-c1.
import type { Page } from "@playwright/test";
import { test as publicTest } from "@playwright/test";
import { expect, test, signIn } from "./fixtures";
import { localDate, addDays } from "../../src/core/dates";

const TODAY = localDate();
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/fase-c1/${name}.png`, fullPage: true });

test("selector en Perfil: alergia estricta, declaración, contradicción y guardado real en la cuenta", async ({ page }) => {
  await page.goto("/ajustes");
  await page.getByTestId("enlace-preferencias").click();
  await expect(page.getByTestId("selector-preferencias")).toBeVisible();
  // Alergia por alérgeno.
  await page.getByRole("tab", { name: /Alergias/ }).click();
  await page.getByRole("button", { name: "Maní", exact: true }).click();
  // Alergia a un alimento buscado con error de tipeo (sin IA).
  await page.getByLabel("Buscar alimento para tus preferencias").fill("paltta");
  await page.getByRole("button", { name: "Palta", exact: true }).click();
  await expect(page.getByTestId("preferencias-elegidas")).toContainText("Palta");
  // Declarar «No tengo alergias conocidas» quita lo marcado (no se guarda una contradicción).
  await page.getByRole("checkbox", { name: "No tengo alergias conocidas" }).click();
  await expect(page.getByText(/Quitamos lo que habías marcado/)).toBeVisible();
  await page.getByRole("checkbox", { name: "No tengo alergias conocidas" }).click();
  await page.getByRole("button", { name: "Maní", exact: true }).click();
  await page.getByLabel("Buscar alimento para tus preferencias").fill("palta");
  await page.getByRole("button", { name: "Palta", exact: true }).click();
  // Una alergia no puede marcarse como favorito.
  await page.getByRole("tab", { name: /Me encantan/ }).click();
  await page.getByLabel("Buscar alimento para tus preferencias").fill("palta");
  await page.getByRole("button", { name: "Palta", exact: true }).click();
  await expect(page.getByText(/no se puede marcar como favorito/)).toBeVisible();
  // Categoría completa en «No me gusta».
  await page.getByRole("tab", { name: /No me gusta/ }).click();
  await page.getByLabel("Buscar alimento para tus preferencias").fill("");
  await page.getByRole("button", { name: "Pescados y mariscos" }).click();
  await page.getByRole("button", { name: /Toda la categoría: Pescados y mariscos/ }).click();
  await shot(page, "01-selector-perfil");
  await page.getByRole("button", { name: "Guardar preferencias" }).click();
  await expect(page.getByTestId("preferencias-guardadas")).toBeVisible();
  // Guardado de verdad en el servidor.
  const r = await page.request.get("/api/preferences");
  const j = await r.json();
  expect(j.version).toBe(1);
  expect(j.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: "alergia", itemType: "alergeno", itemId: "mani" }),
      expect.objectContaining({ kind: "alergia", itemType: "alimento", itemId: "palta" }),
      expect.objectContaining({ kind: "no_gusta", itemType: "categoria", itemId: "pescados_mariscos" }),
    ]),
  );
  await page.reload();
  await expect(page.getByTestId("preferencias-elegidas")).toContainText("Palta");
});

test("preferencias: el servidor rechaza contradicciones, datos inventados y versiones viejas", async ({ page }) => {
  const bad = await page.request.put("/api/preferences", { data: { version: 0, items: [{ kind: "alergia", itemType: "ninguno", itemId: "ninguno" }, { kind: "alergia", itemType: "alergeno", itemId: "mani" }] } });
  expect(bad.status()).toBe(422);
  const fake = await page.request.put("/api/preferences", { data: { version: 0, items: [{ kind: "alergia", itemType: "alimento", itemId: "inventado" }] } });
  expect(fake.status()).toBe(422);
  const ok = await page.request.put("/api/preferences", { data: { version: 0, items: [{ kind: "patron", itemType: "patron", itemId: "vegetariano" }] } });
  expect(ok.status()).toBe(200);
  const stale = await page.request.put("/api/preferences", { data: { version: 0, items: [] } });
  expect(stale.status()).toBe(409);
  expect((await stale.json()).current.items).toHaveLength(1);
});

test("registrar algo restringido: se advierte pero se permite (lo comiste)", async ({ page }) => {
  await page.request.put("/api/preferences", { data: { version: 0, items: [{ kind: "alergia", itemType: "alimento", itemId: "palta" }] } });
  await page.goto("/registro?modo=texto");
  await page.getByRole("textbox").fill("almorcé un completo italiano");
  await expect(page.getByText(/Completo italiano · confirma la porción/)).toBeVisible();
  await page.getByRole("button", { name: "Revisar y confirmar" }).click();
  await expect(page.getByTestId("aviso-restriccion")).toContainText(/palta/i);
  await shot(page, "02-aviso-restriccion");
  const save = page.getByRole("button", { name: "Guardar en mi diario" });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByTestId("registro-confirmado")).toContainText("Guardado en tu diario");
});

test("buscador: categorías, sinónimos chilenos y favoritos primero", async ({ page }) => {
  await page.goto("/registro/resultado?origen=manual");
  await page.getByRole("button", { name: "Agregar alimento" }).click();
  await page.getByLabel("Buscar alimento").fill("aguacate");
  await expect(page.getByTestId("buscador-alimentos").getByRole("button", { name: /^Palta/ })).toBeVisible();
  await page.getByLabel("Buscar alimento").fill("");
  await page.getByRole("button", { name: "Preparaciones habituales" }).click();
  await expect(page.getByTestId("buscador-alimentos").getByRole("button", { name: /Pastel de choclo/ })).toBeVisible();
  await shot(page, "03-buscador-categorias");
  await page.getByTestId("buscador-alimentos").getByRole("button", { name: /Pastel de choclo/ }).click();
  await page.getByRole("button", { name: "Marcar Pastel de choclo como favorito" }).click();
  await expect(page.getByRole("button", { name: "Quitar Pastel de choclo de favoritos" })).toBeVisible();
  await page.goto("/registro/resultado?origen=manual");
  await page.getByRole("button", { name: "Agregar alimento" }).click();
  await expect(page.getByText("Favoritos", { exact: true })).toBeVisible();
  await expect(page.getByTestId("buscador-alimentos").getByRole("button", { name: /Pastel de choclo/ })).toBeVisible();
});

test("comida habitual: guardar, repetir con confirmación (sin duplicar) y copiar la comida de ayer", async ({ page }) => {
  await page.goto("/registro?modo=texto");
  await page.getByRole("textbox").fill("dos huevos y una marraqueta");
  await page.getByRole("button", { name: "Revisar y confirmar" }).click();
  await page.getByLabel("Momento").selectOption("desayuno");
  await page.getByRole("button", { name: "Guardar en mi diario" }).click();
  await expect(page.getByTestId("registro-confirmado")).toContainText("Guardado en tu diario");
  await page.getByRole("button", { name: "Guardar como comida habitual" }).click();
  await page.getByLabel("Nombre de la comida habitual").fill("Desayuno de siempre");
  await page.getByRole("button", { name: "Guardar comida habitual" }).click();
  await expect(page.getByTestId("habitual-guardada")).toBeVisible();
  const favs = (await (await page.request.get("/api/favorites")).json()).favorites;
  expect(favs).toHaveLength(1);
  expect(favs[0].items).toEqual([
    { ref: "catalog:huevo", quantity: 2, unit: "unidad" },
    { ref: "catalog:marraqueta", quantity: 1, unit: "unidad" },
  ]);
  // Repetir: abre la confirmación con las cantidades; guardar dos veces seguidas no duplica.
  await page.goto("/registro/favoritos");
  await expect(page.getByTestId("comidas-habituales")).toContainText("Desayuno de siempre");
  await shot(page, "04-lo-de-siempre");
  await page.getByTestId("comidas-habituales").getByRole("link", { name: "Registrar", exact: true }).click();
  await expect(page.getByTestId("fila-alimento")).toHaveCount(2);
  await expect(page.getByLabel("Cantidad de Huevo de gallina")).toHaveValue("2");
  const before = (await (await page.request.get(`/api/day?date=${TODAY}`)).json()).day.meals.length;
  const save = page.getByRole("button", { name: "Guardar en mi diario" });
  await save.dblclick();
  await expect(page.getByTestId("registro-confirmado")).toBeVisible();
  const after = (await (await page.request.get(`/api/day?date=${TODAY}`)).json()).day.meals.length;
  expect(after).toBe(before + 1);
  // Copiar la comida de ayer: se registra una comida de ayer y se repite hoy.
  const y = addDays(TODAY, -1);
  const m = await page.request.post("/api/meals", { data: { date: y, slot: "almuerzo", origin: "manual", items: [{ ref: "catalog:charquican", quantity: 350, unit: "g" }] } });
  expect(m.ok()).toBe(true);
  await page.goto("/registro/favoritos");
  await expect(page.getByTestId("comidas-ayer")).toContainText("Charquicán");
  await page.getByTestId("comidas-ayer").getByRole("link", { name: "Repetir" }).click();
  await expect(page.getByLabel("Cantidad de Charquicán")).toHaveValue("350");
  await page.getByRole("button", { name: "Guardar en mi diario" }).click();
  await expect(page.getByTestId("registro-confirmado")).toContainText("Almuerzo");
  const today = (await (await page.request.get(`/api/day?date=${TODAY}`)).json()).day.meals;
  expect(today.some((x: { slot: string; items: { ref: string }[] }) => x.slot === "almuerzo" && x.items[0].ref === "catalog:charquican")).toBe(true);
});

test("estilo de vida: opcional, se guarda al tocar y solo acepta valores conocidos", async ({ page }) => {
  await page.goto("/ajustes/estilo-de-vida");
  await expect(page.getByTestId("rutina-avance")).toContainText("0 de");
  await page.getByRole("button", { name: "Hasta 30 min" }).click();
  await page.getByRole("button", { name: "Microondas" }).first().click();
  await expect(page.getByTestId("rutina-avance")).toContainText("2 de");
  await shot(page, "05-rutina");
  await expect.poll(async () => (await (await page.request.get("/api/state")).json()).state.lifestyle?.cookTime).toBe("30");
  const r = await page.request.patch("/api/state", { data: { lifestyle: { cookTime: "30", hack: "<script>", people: 500 } } });
  expect(r.ok()).toBe(true);
  const st = (await (await page.request.get("/api/state")).json()).state.lifestyle;
  expect(st.hack).toBeUndefined();
  expect(st.people).toBeUndefined();
});

publicTest("onboarding: el selector aparece en «¿Cómo comes?» y las preferencias se guardan al final, después del consentimiento", async ({ page }) => {
  await signIn(page);
  await page.goto("/anamnesis");
  await page.getByRole("button", { name: "Comer mejor" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Nombre").fill("Prueba C1");
  await page.getByLabel("Fecha de nacimiento").fill("1992-03-04");
  await page.getByLabel("Estatura (cm)").fill("170");
  await page.getByLabel("Peso actual (kg)").fill("70");
  await page.getByLabel("Sexo para los cálculos").selectOption("masculino");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByTestId("selector-preferencias")).toBeVisible();
  await page.getByRole("checkbox", { name: "Como de todo" }).click();
  await page.getByRole("checkbox", { name: "No tengo alergias conocidas" }).click();
  await shot(page, "06-onboarding-selector");
  // Todavía no hay consentimiento: nada se guarda en el servidor aún.
  expect((await (await page.request.get("/api/preferences")).json()).version).toBe(0);
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("checkbox", { name: /Autorizo el tratamiento/ }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Tu plan está listo")).toBeVisible();
  await page.getByRole("button", { name: "Elegir cómo te hablamos" }).click();
  await expect(page).toHaveURL(/\/personalidad$/);
  const j = await (await page.request.get("/api/preferences")).json();
  expect(j.version).toBe(1);
  expect(j.items.map((i: { kind: string; itemType: string }) => `${i.kind}:${i.itemType}`).sort()).toEqual(["alergia:ninguno", "patron:ninguno"]);
});
