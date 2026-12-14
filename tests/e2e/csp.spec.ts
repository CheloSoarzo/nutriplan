// Fase E1 (SEG-12): la CSP completa no bloquea nada propio. Se registran las violaciones en cada página.
import { demoAccount, expect, test } from "./fixtures";

const PAGES = ["/", "/ciencia", "/privacidad", "/hoy", "/plan", "/diario", "/progreso", "/compras", "/despensa", "/juntos", "/documentos", "/ajustes", "/asistente", "/progreso/inbody"];

test("la política de seguridad de contenido no bloquea recursos propios", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener("securitypolicyviolation", (e) =>
      (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`),
    );
  });
  await demoAccount(page);
  const header = (await page.request.get("/")).headers()["content-security-policy"] ?? "";
  expect(header).toContain("default-src 'self'");
  expect(header).toContain("frame-ancestors 'none'");
  for (const path of PAGES) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    await page.waitForTimeout(300);
    const v = await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
    expect(v, path).toEqual([]);
  }
});

// SEG-22 (fase E1): el panel de demostración de organización no existe para una cuenta que no es de administración.
test("el panel de demostración /org no se abre sin administración", async ({ page }) => {
  const { signIn, completeOnboarding } = await import("./fixtures");
  await signIn(page, `e1_${Date.now()}_${process.pid}@no-admin.cl`);
  await completeOnboarding(page);
  const r = await page.goto("/org/templo-m");
  expect(r?.status()).toBe(404);
});

// Fase E2: el estado para el monitoreo responde sin sesión y sin datos de personas.
test("GET /api/health responde sin sesión, sin datos personales y sin caché", async ({ request }) => {
  const r = await request.get("/api/health");
  expect(r.status()).toBe(200);
  expect(r.headers()["cache-control"]).toContain("no-store");
  const body = await r.json();
  expect(Object.keys(body).sort()).toEqual(["database", "ok", "staging", "version"]);
  expect(body.database).toBe("ok");
});

// Fase E (decisión del propietario: servidor en São Paulo): la política de privacidad informa dónde están los datos.
test("la política de privacidad informa la ubicación de los datos", async ({ request }) => {
  const html = await (await request.get("/privacidad")).text();
  expect(html).toContain("Dónde se guardan tus datos");
  expect(html).toContain("São Paulo, Brasil");
  expect(html).toContain("transferencia internacional");
});
