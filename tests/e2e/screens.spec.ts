import { expect, test, signIn, signInAdmin, completeOnboarding, seed, E2E_BODY, E2E_TARGETS, kcal, magicLinkFor, ask } from "./fixtures";
import { test as publicTest } from "@playwright/test";
import { shortDate } from "../../src/lib/format";
import { todayIso } from "../../src/mocks/plan";

const TODAY = todayIso();
const REST = E2E_TARGETS.descanso;
const FUERZA = E2E_TARGETS.fuerza;
// Evaluaciones y medidas explícitas de la prueba (antes venían de datos de demostración de la app).
const PRIOR_EVAL = { date: "2026-12-01", weightKg: 81.0, fatPct: 21.2, muscleKg: 36.8, visceral: 8, waterPct: 55.9, device: "Fitdays" };
const PRIOR_MEASURES = [
  { date: "2026-09-02", weightKg: 84.6, heightCm: 178, waistCm: 94, hipCm: 102, neckCm: 40, armCm: 34, thighCm: 58 },
  { date: "2026-12-01", weightKg: 81.0, heightCm: 178, waistCm: 89, hipCm: 100, neckCm: 39, armCm: 34.5, thighCm: 57 },
];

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
  ["11-resultado-texto", "/registro/resultado?origen=texto&texto=" + encodeURIComponent("almorcé lentejas con un huevo")],
  ["12-entrenamiento", "/entrenamiento"],
  ["13-progreso", "/progreso"],
  ["14-ajustes", "/ajustes"],
  ["15-panel-templo-m", "/org/templo-m"],
  ["16-preparacion", `/comida/${todayIso()}-descanso-2`],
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
        // El panel de demostración es solo para administración (correo explícito en ADMIN_EMAILS, fase E).
        if (name === "15-panel-templo-m") await signInAdmin(page, `org-${scheme}`);
        if (name === "19-consumo-ia") await signInAdmin(page, `ia-${scheme}`);
        const res = await page.goto(path);
        expect(res?.status()).toBe(200);
        if (name === "11-resultado-texto") await page.getByText("Total (lo confirma el servidor al guardar)").waitFor();
        await page.waitForTimeout(400);
        // Firefox y WebKit no aceptan capturas de más de 32.767 px de alto en píxeles del equipo (la portada a 3× los supera):
        // ahí la captura se toma a escala CSS. El control de errores de la página no cambia.
        const css = test.info().project.use.browserName !== "chromium" && !!(await page.evaluate(() => document.documentElement.scrollHeight * devicePixelRatio > 32000));
        await page.screenshot({ path: `test-results/screens/${scheme}/${name}.png`, fullPage: true, ...(css ? { scale: "css" as const } : {}) });
        expect(errors).toEqual([]);
      });
    }
  });
}

test("producción: sin modos simulados ni éxito falso al registrar", async ({ page }) => {
  await page.goto("/hoy");
  await page.getByRole("button", { name: "Registro rápido" }).click();
  await expect(page.getByRole("link", { name: "Texto" })).toBeVisible();
  for (const name of ["Voz", "Código de barras"]) await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
  // Foto: no hay lectura simulada; se ofrece el asistente (IA real con permiso).
  await page.goto("/registro?modo=camara");
  await expect(page.getByRole("link", { name: "Ir al asistente" })).toBeVisible();
  await expect(page.getByText("IA simulada")).toHaveCount(0);
  for (const mode of ["Voz", "Código"]) await expect(page.getByRole("button", { name: mode, exact: true })).toHaveCount(0);
  // Texto: cálculo real; el éxito aparece solo después de que el servidor confirma la escritura (fase B).
  await page.goto("/registro/resultado?origen=texto&texto=" + encodeURIComponent("almorcé lentejas con un huevo"));
  await page.getByText("Total (lo confirma el servidor al guardar)").waitFor();
  await expect(page.getByText("Guardado en tu diario")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /próximamente/ })).toHaveCount(0);
  // Resultado simulado de foto: no existe en producción (no aparecen alimentos inventados).
  await page.goto("/registro/resultado?origen=foto");
  await expect(page.getByText("IA simulada")).toHaveCount(0);
  await expect(page.getByTestId("fila-alimento")).toHaveCount(0);
  // Integraciones: ninguna aparece conectada.
  await page.goto("/entrenamiento");
  await expect(page.getByText(/Conectado/)).toHaveCount(0);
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
  await expect(page.getByText(new RegExp(`día de descanso: tu objetivo es [\\d.]+ kcal y ${REST.carbs} g de carbohidratos`))).toBeVisible();
});

test("flujo: el asistente propone un cambio de comida y se aplica al confirmar", async ({ page }) => {
  await ask(page, "Cámbiame la cena");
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
  await expect(page.getByText(`de ${kcal(REST.kcal)} kcal`)).toBeVisible();
  await page.getByRole("button", { name: "Agregar entrenamiento" }).click();
  await page.getByRole("button", { name: "Agregar al día" }).click();
  await expect(page.getByText(new RegExp(`Tu objetivo pasa a ${kcal(FUERZA.kcal)} kcal`))).toBeVisible();
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByText(`de ${kcal(FUERZA.kcal)} kcal`)).toBeVisible();
  // La estrategia deportiva aparece con la sesión real y se ve igual en el Plan.
  await expect(page.getByText("Antes", { exact: true })).toBeVisible();
  await page.goto("/plan");
  await expect(page.getByText(`de ${kcal(FUERZA.kcal)}`).first()).toBeVisible();
  await page.goto("/hoy");
  await page.getByRole("button", { name: "Quitar Pesas" }).click();
  await expect(page.getByText(`de ${kcal(REST.kcal)} kcal`)).toBeVisible();
  // Lo quitado quedó guardado en la cuenta (sin esperar a nada más): al recargar sigue quitado.
  await page.reload();
  await expect(page.getByText(`de ${kcal(REST.kcal)} kcal`)).toBeVisible();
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
  await seed(page, { bodyEvals: [PRIOR_EVAL] });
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
  await seed(page, { measurements: PRIOR_MEASURES });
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
  await expect(page.getByTestId("measure-history").locator("tbody tr").first()).toContainText(shortDate(TODAY));
  await page.reload();
  await expect(page.getByTestId("measure-history").locator("tbody tr")).toHaveCount(3);
});

test("flujo: el asistente está en el dashboard, después de las comidas, y responde ahí mismo", async ({ page }) => {
  await page.goto("/hoy");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("link", { name: "Abrir asistente" })).toHaveCount(0);
  // «Hoy simple» (14/12): primero lo que queda del día y las comidas; el asistente va después, en la misma pantalla.
  const assistant = page.getByRole("region", { name: "Asistente" });
  const ring = page.getByText("kcal restantes");
  expect((await assistant.boundingBox())!.y).toBeGreaterThan((await ring.boundingBox())!.y);
  await assistant.getByRole("button", { name: "¿Por qué menos carbohidratos hoy?" }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(assistant.getByText(new RegExp(`día de descanso: tu objetivo es [\\d.]+ kcal y ${REST.carbs} g de carbohidratos`))).toBeVisible();
  await assistant.getByRole("link", { name: /Ver conversación completa/ }).click();
  await expect(page).toHaveURL(/\/asistente/);
  await expect(page.getByText(new RegExp(`día de descanso: tu objetivo es [\\d.]+ kcal y ${REST.carbs} g`))).toBeVisible();
  // Al volver a abrir la app, la tarjeta de Hoy parte en blanco; lo conversado sigue en la conversación completa.
  await page.goto("/hoy");
  await page.waitForLoadState("networkidle");
  const fresh = page.getByRole("region", { name: "Asistente" });
  await expect(fresh.getByRole("link", { name: /Ver conversación completa/ })).toBeVisible();
  await expect(fresh.getByText(/tu objetivo es [\d.]+ kcal/)).toHaveCount(0);
  await expect(fresh.getByRole("button", { name: "¿Por qué menos carbohidratos hoy?" })).toBeVisible();
  await page.goto("/plan");
  await expect(page.getByRole("link", { name: "Abrir asistente" })).toBeVisible();
});

test("flujo: en Plan cada plato es una fila; al tocarlo se ven sus ingredientes", async ({ page }) => {
  // «Plan simple» (14/12): la lista no despliega ingredientes ni macros; el detalle del plato los muestra.
  await page.goto("/plan");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: /Ingredientes \(/ })).toHaveCount(0);
  await page.locator('a[href^="/comida/"]').first().click();
  await expect(page).toHaveURL(/\/comida\//);
  await expect(page.getByText(/ingredientes/i).first()).toBeVisible();
});

test("flujo: una tirada larga cambia el objetivo, la minuta y la alimentación durante", async ({ page }) => {
  await page.goto("/plan?dia=2026-12-12");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Agregar entrenamiento a este día" }).click();
  await page.getByRole("button", { name: "Ciclismo" }).click();
  await page.getByLabel("Duración en minutos").fill("240");
  await page.getByRole("button", { name: "Agregar al día" }).click();
  await page.getByRole("button", { name: "Listo" }).click();
  await expect(page.getByText("Sábado · día de prolongado", { exact: true })).toBeVisible();
  // Fase D: el día en la tira semanal también lo anuncia a lectores de pantalla.
  await expect(page.getByRole("link", { name: "Sábado 12, día de prolongado" })).toBeVisible();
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
  await ask(page, "No me gusta el salmón");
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
  await ask(page, "Me encanta la palta");
  await expect(page.getByText(/Lo recordaré: palta/)).toBeVisible();
  const email = await page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.email as string);
  await page.goto("/ajustes");
  await page.waitForLoadState("networkidle"); // WebKit: un toque antes de hidratar se pierde (COMPATIBILIDAD_NAVEGADORES.md)
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("np-")).length)).toBe(0);
  // La página /entrar puede volver a instalar el service worker, que solo guarda archivos estáticos sin datos
  // (public/sw.js). Lo que importa: ninguna caché guarda API, páginas de la app ni nada de la persona.
  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
    return out;
  });
  expect(cached.filter((p) => !(p === "/sin-conexion" || p.startsWith("/_next/static/") || p.startsWith("/brand/")))).toEqual([]);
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
  await ask(page, "No me gusta el pescado");
  await expect(page.getByText(/Lo recordaré/)).toBeVisible();
  const other = await browser.newPage();
  await signIn(other);
  await completeOnboarding(other);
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
  // En producción no hay enlace a /dev/correos ni la página existe (corrección fase B).
  await expect(page.getByRole("link", { name: "Ver correos de desarrollo" })).toHaveCount(0);
  expect((await page.request.get("/dev/correos")).status()).toBe(404);
  await page.goto(await magicLinkFor("nueva@ejemplo.cl"));
  await expect(page).toHaveURL(/\/(hoy|anamnesis)/);
  expect((await page.request.get("/api/memory")).status()).toBe(200);
});

test("flujo: consumo de IA muestra métricas sin contenido", async ({ page }) => {
  await signInAdmin(page, "ia-flujo");
  await ask(page, "¿Cómo va mi día?");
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

publicTest("onboarding obligatorio: cuenta nueva no ve Hoy sin perfil, consentimiento y trato", async ({ page }) => {
  await signIn(page);
  // El servidor redirige, no solo el enlace de Google.
  for (const path of ["/hoy", "/plan", "/asistente", "/personalidad"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/anamnesis/);
  }
  // Paso a paso por la pantalla real.
  await page.getByRole("button", { name: "Comer mejor" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Nombre").fill("Ana");
  await page.getByLabel("Fecha de nacimiento").fill("1990-05-20");
  await page.getByLabel("Estatura (cm)").fill("165");
  await page.getByLabel("Peso actual (kg)").fill("62");
  await page.getByLabel("Sexo para los cálculos").selectOption("femenino");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  // Fase C1: el texto libre sigue disponible detrás del selector (compatibilidad con perfiles anteriores).
  await page.getByRole("button", { name: "Prefiero escribirlo en texto libre" }).click();
  await page.getByLabel("Alergias e intolerancias").fill("maní");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  // Privacidad: sin el consentimiento obligatorio no se avanza.
  await expect(page.getByRole("button", { name: "Continuar" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /Autorizo el tratamiento de mis datos de salud/ }).click();
  await page.getByRole("switch", { name: "Permitir IA en la nube" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Tu plan está listo")).toBeVisible();
  await page.getByRole("button", { name: "Elegir cómo te hablamos" }).click();
  await expect(page).toHaveURL(/\/personalidad$/);
  // Sin elegir el trato todavía, Hoy sigue cerrado.
  await page.goto("/hoy");
  await expect(page).toHaveURL(/\/personalidad$/);
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  // Los consentimientos quedaron en la cuenta (no en el teléfono).
  const c = await (await page.request.get("/api/consent")).json();
  expect(c.consents.datos_salud.current).toBe(true);
  expect(c.consents.ia_nube.granted).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("np-ai-cloud"))).toBeNull();
});

publicTest("el servidor rechaza un perfil de menor de edad aunque el teléfono lo mande", async ({ page }) => {
  await signIn(page);
  // Sin consentimiento de datos de salud el servidor ni siquiera procesa el perfil (fase B).
  const sin = await page.request.patch("/api/state", { data: { body: E2E_BODY } });
  expect(sin.status()).toBe(403);
  await page.request.post("/api/consent", { data: { kind: "datos_salud", granted: true } });
  const r = await page.request.patch("/api/state", { data: { body: { ...E2E_BODY, birthDate: "2012-01-01" } } });
  expect(r.status()).toBe(422);
  expect((await r.json()).error).toMatch(/mayores de 18/);
});

publicTest("alergias y restricciones: el plan, las alternativas y las compras las respetan", async ({ page }) => {
  await signIn(page);
  // Fase C1: el kiwi entró al catálogo; para probar el aviso se usa un alimento que todavía no está (lúcuma).
  await completeOnboarding(page, { ...E2E_BODY, restrictions: ["Vegano"], allergies: "maní, lúcuma" });
  await page.goto("/plan");
  await page.waitForLoadState("networkidle");
  const plan = await page.locator("main").innerText();
  for (const word of ["Pollo", "Salmón", "Huevo", "Yogur", "Quesillo", "Posta", "pavo"]) expect(plan, word).not.toContain(word);
  // Lo que no reconocemos se avisa en vez de afirmar que está excluido.
  await expect(page.getByText(/No reconocemos «lucuma»/)).toBeVisible();
  await page.goto("/compras");
  await page.waitForLoadState("networkidle");
  const shop = await page.locator("main").innerText();
  for (const word of ["Leche", "Huevos", "Pechuga", "Salmón", "Yogur"]) expect(shop, word).not.toContain(word);
  // El asistente no propone una comida incompatible aunque la pidan.
  await ask(page, "Cámbiame la cena por salmón");
  const swap = page.getByRole("button", { name: /^Cambiar cena por / });
  if (await swap.count()) expect(await swap.first().textContent()).not.toMatch(/salm|pollo|huevo|posta/i);
});

test("consentimiento de IA persiste al cerrar sesión y volver a entrar", async ({ page }) => {
  await page.goto("/ajustes");
  await page.waitForLoadState("networkidle");
  const sw = page.getByRole("switch", { name: "Permitir IA en la nube" });
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  const email = await page.evaluate(async () => (await (await fetch("/api/auth/get-session")).json())?.user?.email as string);
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await signIn(page, email);
  await page.goto("/ajustes");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("switch", { name: "Permitir IA en la nube" })).toHaveAttribute("aria-checked", "true");
  // Revocar también queda guardado.
  await page.getByRole("switch", { name: "Permitir IA en la nube" }).click();
  await expect(page.getByRole("switch", { name: "Permitir IA en la nube" })).toHaveAttribute("aria-checked", "false");
  await page.reload();
  await expect(page.getByRole("switch", { name: "Permitir IA en la nube" })).toHaveAttribute("aria-checked", "false");
});

test("exportar los datos y eliminar la cuenta", async ({ page }) => {
  await seed(page, { measurements: PRIOR_MEASURES });
  const exp = await page.request.get("/api/account/export");
  expect(exp.ok()).toBe(true);
  const data = await exp.json();
  expect(data.formato).toBe("eat4fun-exportacion-v6");
  expect(Array.isArray(data.diario_de_comidas)).toBe(true);
  expect(data.perfil_y_datos.data.body.weightKg).toBe(E2E_BODY.weightKg);
  expect(data.consentimientos.length).toBeGreaterThan(0);
  // Sin confirmar no se borra nada.
  expect((await page.request.delete("/api/account", { data: {} })).status()).toBe(400);
  await page.goto("/ajustes");
  // Igual que el resto de la suite: esperar la carga inicial antes de tocar (Firefox/WebKit pueden perder un toque
  // durante la hidratación; ver COMPATIBILIDAD_NAVEGADORES.md).
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /Eliminar mi cuenta/ }).click();
  await expect(page.getByRole("button", { name: "Eliminar definitivamente" })).toBeDisabled();
  await page.getByLabel("Escribe ELIMINAR para confirmar").fill("ELIMINAR");
  await page.getByRole("button", { name: "Eliminar definitivamente" }).click();
  await expect(page).toHaveURL(/\/\?cuenta=eliminada$/);
  // La sesión ya no existe y los datos tampoco.
  expect((await page.request.get("/api/state")).status()).toBe(401);
});

test("otro sitio no puede cambiar datos con la sesión de la persona", async ({ page }) => {
  const r = await page.request.patch("/api/state", { data: { trainings: [] }, headers: { origin: "https://malicioso.example" } });
  expect(r.status()).toBe(403);
});
