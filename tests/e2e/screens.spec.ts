import { expect, test, signIn } from "./fixtures";
import { test as publicTest } from "@playwright/test";

// Recorre las pantallas en modo claro y oscuro, verifica que carguen sin errores y guarda capturas tamaño iPhone.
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
  ["16-preparacion", "/comida/2026-12-10-descanso-2"],
  ["17-agregar-inbody", "/progreso/inbody"],
  ["18-medidas", "/medidas"],
  ["19-consumo-ia", "/ajustes/ia"],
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
  await page.getByRole("button", { name: "¿Por qué menos carbohidratos hoy?" }).click();
  await expect(page.getByText(/día de descanso: tu objetivo es [\d.]+ kcal y 212 g de carbohidratos/)).toBeVisible();
});

test("flujo: el asistente propone un cambio de comida y se aplica al confirmar", async ({ page }) => {
  await page.goto("/asistente?q=" + encodeURIComponent("Cámbiame la cena"));
  const apply = page.getByRole("button", { name: /^Cambiar cena por / });
  await expect(apply).toBeVisible();
  const title = (await apply.textContent())!.replace(/^Cambiar cena por /, "");
  await apply.click();
  await expect(page.getByRole("button", { name: "Listo" })).toBeVisible();
  await page.goto("/hoy");
  const card = page.locator('a[href^="/comida/"]').filter({ hasText: "Cena" });
  await expect(card).toContainText(new RegExp(title, "i"));
  await card.click();
  // La comida propuesta trae su preparación, igual que las del plan.
  await expect(page.getByText("Preparación", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Volver a la comida original" }).click();
  await expect(page.getByRole("button", { name: "Volver a la comida original" })).toHaveCount(0);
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
  // La estrategia deportiva aparece con la sesión real y se ve igual en el Plan.
  await expect(page.getByText("Antes", { exact: true })).toBeVisible();
  await page.goto("/plan");
  await expect(page.getByText("de 2.160").first()).toBeVisible();
  await page.goto("/hoy");
  await page.getByRole("button", { name: "Quitar Pesas" }).click();
  await expect(page.getByText("de 1.930 kcal")).toBeVisible();
});

test("flujo: tocar una comida muestra su preparación", async ({ page }) => {
  await page.goto("/hoy");
  await page.waitForLoadState("networkidle");
  await page.locator('a[href^="/comida/"]').filter({ hasText: "Almuerzo" }).first().click();
  await expect(page).toHaveURL(/\/comida\//);
  await expect(page.getByRole("heading", { name: "Preparación" })).toBeVisible();
  await expect(page.getByText("Ingredientes")).toBeVisible();
});

test("flujo: leer un informe Fitdays con OCR local, revisar, interpretar y guardar", async ({ page }) => {
  test.setTimeout(120_000);
  const external: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (!["localhost", "127.0.0.1"].includes(u.hostname) && u.protocol.startsWith("http")) external.push(r.url());
  });
  await page.goto("/progreso");
  await page.waitForLoadState("networkidle");
  await page.getByRole("link", { name: "Bioimpedancia" }).click();
  await page.getByTestId("inbody-file").setInputFiles("tests/fixtures/informe-ficticio.png");
  await expect(page.getByText("Revisa lo que leímos")).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText("Fitdays", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Peso", { exact: true })).toHaveValue("80,4");
  await expect(page.getByLabel("Grasa corporal")).toHaveValue("20,5");
  await expect(page.getByLabel("Músculo esquelético")).toHaveValue("37");
  await expect(page.getByLabel("Grasa visceral")).toHaveValue("8");
  await expect(page.getByLabel("Metabolismo basal")).toHaveValue("1752");
  await expect(page.getByTestId("insights")).toContainText("Tu grasa corporal se mantiene estable");
  await page.getByLabel("Grasa corporal").fill("23,5");
  await expect(page.getByTestId("insights")).toContainText("La grasa corporal subió 2,3 puntos");
  await page.getByLabel("Grasa corporal").fill("20,5");
  await page.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(page).toHaveURL(/\/progreso$/);
  await expect(page.getByText("10 dic comparada con 1 dic")).toBeVisible();
  // La imagen se leyó en el navegador: ninguna petición salió del servidor local.
  expect(external).toEqual([]);
});

test("flujo: medidas antropométricas en el perfil", async ({ page }) => {
  await page.goto("/ajustes");
  await page.waitForLoadState("networkidle");
  await page.getByRole("link", { name: /Medidas antropométricas/ }).click();
  await expect(page.getByTestId("indicators")).toContainText("25,6");
  await page.getByLabel("Peso").fill("80");
  await page.getByLabel("Cintura").fill("87");
  await page.getByLabel("Cadera").fill("99");
  await expect(page.getByTestId("indicators")).toContainText("0,49");
  await page.getByLabel("Cuello").fill("5");
  await expect(page.getByText("Entre 20 y 70 cm")).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar medidas" })).toBeDisabled();
  await page.getByLabel("Cuello").fill("");
  await page.getByRole("button", { name: "Guardar medidas" }).click();
  await expect(page.getByText("Medidas guardadas")).toBeVisible();
  await expect(page.getByTestId("measure-history").locator("tbody tr").first()).toContainText("10 dic");
  await page.reload();
  await expect(page.getByTestId("measure-history").locator("tbody tr")).toHaveCount(3);
});

test("flujo: el asistente está en el dashboard después del saludo y responde ahí mismo", async ({ page }) => {
  await page.goto("/hoy");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("link", { name: "Abrir asistente" })).toHaveCount(0);
  // Va justo después del saludo, antes del anillo de kcal.
  const assistant = page.getByRole("region", { name: "Asistente" });
  const ring = page.getByText("kcal restantes");
  expect((await assistant.boundingBox())!.y).toBeLessThan((await ring.boundingBox())!.y);
  await assistant.getByRole("button", { name: "¿Por qué menos carbohidratos hoy?" }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(assistant.getByText(/día de descanso: tu objetivo es [\d.]+ kcal y 212 g de carbohidratos/)).toBeVisible();
  await assistant.getByRole("link", { name: /Ver conversación completa/ }).click();
  await expect(page.getByText(/día de descanso: tu objetivo es [\d.]+ kcal y 212 g/)).toBeVisible();
  await page.goto("/plan");
  await expect(page.getByRole("link", { name: "Abrir asistente" })).toBeVisible();
});

test("flujo: ingredientes se expanden y contraen sin salir de la pantalla", async ({ page }) => {
  await page.goto("/plan");
  await page.waitForLoadState("networkidle");
  const toggle = page.getByRole("button", { name: /Ingredientes \(/ }).first();
  await toggle.click();
  await expect(page.getByRole("button", { name: "Ocultar ingredientes" })).toHaveAttribute("aria-expanded", "true");
  await expect(page).toHaveURL(/\/plan$/);
  await page.getByRole("button", { name: "Ocultar ingredientes" }).click();
  await expect(page.getByRole("button", { name: "Ocultar ingredientes" })).toHaveCount(0);
});

test("flujo: una tirada larga cambia el objetivo, la minuta y la alimentación durante", async ({ page }) => {
  await page.goto("/plan?dia=2026-12-12");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Agregar entrenamiento a este día" }).click();
  await page.getByRole("button", { name: "Ciclismo" }).click();
  await page.getByLabel("Duración en minutos").fill("240");
  await page.getByRole("button", { name: "Agregar al día" }).click();
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByText("Día de prolongado")).toBeVisible();
  await expect(page.getByText("75 g de carbohidratos por hora")).toBeVisible();
  await expect(page.getByText(/Durante ciclismo \(240 min\)/)).toBeVisible();
});

test("accesibilidad: botones de la navegación y de quitar tienen al menos 44 px", async ({ page }) => {
  await page.goto("/hoy");
  await page.waitForLoadState("networkidle");
  for (const name of ["Registro rápido", "Agregar entrenamiento", "Enviar pregunta"]) {
    const box = await page.getByRole("button", { name }).first().boundingBox();
    expect(box!.height, name).toBeGreaterThanOrEqual(44);
    expect(box!.width, name).toBeGreaterThanOrEqual(44);
  }
});

test("flujo: el asistente recuerda lo que no te gusta, lo muestra en Perfil y se puede olvidar", async ({ page }) => {
  await page.goto("/asistente?q=" + encodeURIComponent("No me gusta el salmón"));
  await expect(page.getByText(/Lo recordaré: salmon/)).toBeVisible();
  await expect(page.locator('[data-mode="respaldo"]').first()).toContainText("Respaldo sin IA");
  // La conversación queda guardada para esta sesión.
  await page.reload();
  await expect(page.getByText("No me gusta el salmón")).toBeVisible();
  await page.goto("/ajustes");
  const list = page.getByTestId("memory-list");
  await expect(list).toContainText("Evita: salmon");
  await page.getByRole("button", { name: "Olvidar salmon" }).click();
  await expect(list).not.toContainText("salmon");
});

test("flujo: cerrar sesión limpia el teléfono; la cuenta conserva su memoria", async ({ page }) => {
  await page.goto("/asistente?q=" + encodeURIComponent("Me encanta la palta"));
  await expect(page.getByText(/Lo recordaré: palta/)).toBeVisible();
  const email = await page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.email as string);
  await page.goto("/ajustes");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("np-")).length)).toBe(0);
  expect(await page.evaluate(async () => (await caches.keys()).length)).toBe(0);
  // Sin sesión, las pantallas y la API piden entrar.
  await page.goto("/asistente");
  await expect(page).toHaveURL(/\/entrar$/);
  expect((await page.request.get("/api/memory")).status()).toBe(401);
  // Al volver a entrar con la misma cuenta, la memoria sigue ahí (guardada en el servidor, no en el teléfono).
  await signIn(page, email);
  await page.goto("/ajustes");
  await expect(page.getByTestId("memory-list")).toContainText("palta");
});

test("flujo: otra cuenta no ve la conversación ni la memoria de la primera", async ({ page, browser }) => {
  await page.goto("/asistente?q=" + encodeURIComponent("No me gusta el pescado"));
  await expect(page.getByText(/Lo recordaré/)).toBeVisible();
  const other = await browser.newPage();
  await signIn(other);
  await other.goto("/asistente");
  await expect(other.getByText("No me gusta el pescado")).toHaveCount(0);
  await other.goto("/ajustes");
  await expect(other.getByTestId("memory-list")).toContainText("Todavía nada");
  await expect(other.getByTestId("memory-list")).not.toContainText("pescado");
  await other.close();
});

publicTest("entrar: sin sesión, la app lleva a /entrar y ofrece Google y enlace por correo", async ({ page }) => {
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByRole("heading", { name: "Entra a eat4fun" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Continuar con Apple/ })).toBeDisabled();
  await page.getByLabel("Correo").fill("nueva@ejemplo.cl");
  await page.getByRole("button", { name: "Enviarme un enlace" }).click();
  await expect(page.getByText("Revisa tu correo")).toBeVisible();
  await page.getByRole("link", { name: "Ver correos de desarrollo" }).click();
  await page.locator("li", { hasText: "nueva@ejemplo.cl" }).first().getByRole("link").click();
  await expect(page).toHaveURL(/\/(hoy|anamnesis)/);
  expect((await page.request.get("/api/memory")).status()).toBe(200);
});

test("flujo: consumo de IA muestra métricas sin contenido", async ({ page }) => {
  await page.goto("/asistente?q=" + encodeURIComponent("¿Cómo va mi día?"));
  await expect(page.locator('[data-mode]').first()).toBeVisible();
  await page.goto("/ajustes/ia");
  await expect(page.getByText("Solicitudes", { exact: true })).toBeVisible();
  await expect(page.getByText("Respuestas de respaldo")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Presupuesto usado" })).toBeVisible();
  await expect(page.getByText("Meta por usuario al mes")).toBeVisible();
});

test("flujo: foto en el asistente sin modelo que vea pide la descripción", async ({ page }) => {
  await page.goto("/hoy");
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  await page.getByTestId("assistant-photo").first().setInputFiles({ name: "plato.png", mimeType: "image/png", buffer: png });
  await expect(page.getByAltText("Foto enviada").first()).toBeVisible();
  await expect(page.getByText(/Para leer fotos necesito la IA/).first()).toBeVisible();
});
