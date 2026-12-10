import { expect, test } from "@playwright/test";

// Recorre las 15 pantallas en modo claro y oscuro, verifica que carguen sin errores y guarda capturas tamaño iPhone.
const SCREENS: [string, string][] = [
  ["01-bienvenida", "/"],
  ["02-anamnesis", "/anamnesis"],
  ["03-personalidad", "/personalidad"],
  ["04-hoy", "/hoy"],
  ["05-minuta", "/plan"],
  ["06-calendario", "/plan/calendario"],
  ["07-compras", "/compras"],
  ["08-meal-prep", "/meal-prep"],
  ["09-asistente", "/asistente"],
  ["10-registro-camara", "/registro?modo=camara"],
  ["11-resultado-foto", "/registro/resultado?origen=foto"],
  ["12-entrenamiento", "/entrenamiento"],
  ["13-progreso", "/progreso"],
  ["14-ajustes", "/ajustes"],
  ["15-panel-templo-m", "/org/templo-m"],
];

for (const scheme of ["light", "dark"] as const) {
  test.describe(`modo ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    for (const [name, path] of SCREENS) {
      test(`${name}`, async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
        const res = await page.goto(path);
        expect(res?.status()).toBe(200);
        if (name === "11-resultado-foto") await page.getByText("Total calculado").waitFor();
        await page.waitForTimeout(400);
        await page.screenshot({ path: `test-results/screens/${scheme}/${name}.png`, fullPage: true });
        expect(errors).toEqual([]);
      });
    }
  });
}

test("flujo: registrar almuerzo con foto y confirmar", async ({ page }) => {
  await page.goto("/hoy");
  await page.getByRole("button", { name: "Registro rápido" }).click();
  await page.getByRole("link", { name: "Foto del plato" }).click();
  await page.getByRole("button", { name: "Tomar foto" }).click();
  await page.getByText("Total calculado").waitFor();
  await expect(page.getByText("Sin datos en el catálogo")).toBeVisible();
  await page.getByRole("button", { name: "Confirmar y registrar" }).click();
  await expect(page.getByText("La foto se eliminó al confirmar.")).toBeVisible();
});

test("flujo: texto libre se entiende en el teléfono", async ({ page }) => {
  await page.goto("/registro?modo=texto");
  await page.getByRole("textbox").fill("almorcé lentejas con un huevo y ensalada");
  await expect(page.getByText("Lentejas guisadas · 300 g")).toBeVisible();
});

test("flujo: el asistente responde con datos del plan", async ({ page }) => {
  await page.goto("/asistente");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "¿Por qué tantos carbohidratos hoy?" }).click();
  await expect(page.getByText(/día de descanso: tu objetivo es 212 g/)).toBeVisible();
});

test("flujo: cambiar el trato actualiza la vista previa", async ({ page }) => {
  await page.goto("/ajustes");
  await page.getByRole("button", { name: /Neutro/ }).click();
  await page.getByRole("button", { name: /Profesional/ }).first().click();
  await expect(page.getByText("Te damos la bienvenida de vuelta. Retomamos el plan desde hoy.")).toBeVisible();
});

test("flujo: el día parte en descanso y cambia al agregar un entrenamiento", async ({ page }) => {
  await page.goto("/hoy");
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Hoy es día de descanso")).toBeVisible();
  await expect(page.getByText("de 1.930 kcal")).toBeVisible();
  await page.getByRole("button", { name: "Agregar entrenamiento" }).click();
  await page.getByRole("button", { name: "Agregar al día" }).click();
  await expect(page.getByText(/Tu objetivo pasa a 2.160 kcal/)).toBeVisible();
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByText("de 2.160 kcal")).toBeVisible();
  await page.getByRole("button", { name: "Quitar Pesas" }).click();
  await expect(page.getByText("de 1.930 kcal")).toBeVisible();
});
