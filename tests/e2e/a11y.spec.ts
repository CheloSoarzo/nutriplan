// Fase D: auditoría automática de accesibilidad (axe-core, reglas WCAG 2.0/2.1/2.2 A y AA) en las pantallas
// principales, claro y oscuro, escritorio y teléfono. La revisión automática no reemplaza una prueba con lectores de
// pantalla ni con personas: ver docs/fase-d-accesibilidad.md.
import { appendFileSync, mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { demoAccount } from "./fixtures";

const OUT = "test-results/fase-d";
mkdirSync(OUT, { recursive: true });
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PUBLIC = ["/", "/ciencia", "/entrar", "/privacidad"];
const APP = ["/hoy", "/diario", "/plan", "/plan/semana", "/progreso", "/compras", "/despensa", "/meal-prep", "/vida-real", "/documentos", "/juntos", "/ajustes", "/ajustes/instalar", "/asistente"];

type Row = { path: string; mode: string; width: number; id: string; impact: string | null | undefined; nodes: number; help: string; targets: string[] };

async function audit(page: Page, path: string, mode: string, width: number, rows: Row[]) {
  // Sin "networkidle": algunas pantallas consultan el servidor periódicamente. Se espera el contenido principal.
  const t0 = Date.now();
  await page.goto(path, { waitUntil: "domcontentloaded" });
  console.log(`[a11y] ${mode} ${width} ${path} cargó en ${Date.now() - t0} ms`);
  await page.locator("main").first().waitFor();
  await page.waitForTimeout(1200);
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  appendFileSync(`${OUT}/axe-${mode}-${width}.jsonl`, r.violations.map((v) => JSON.stringify({ path, id: v.id, impact: v.impact, targets: v.nodes.slice(0, 4).map((n) => n.target.join(" ")) })).join("\n") + (r.violations.length ? "\n" : ""));
  for (const v of r.violations) rows.push({ path, mode, width, id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} :: ${n.failureSummary?.split("\n").slice(1, 2).join("")}`) });
}

for (const mode of ["light", "dark"] as const)
  for (const width of [1440, 390])
    test(`axe WCAG 2.2 AA · ${mode} · ${width}px`, async ({ browser }) => {
      test.setTimeout(300_000);
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: mode, isMobile: width < 768, hasTouch: width < 768 });
      const page = await ctx.newPage();
      const rows: Row[] = [];
      for (const p of PUBLIC) await audit(page, p, mode, width, rows);
      await demoAccount(page);
      for (const p of APP) await audit(page, p, mode, width, rows);
      await ctx.close();
      const serious = rows.filter((r) => r.impact === "serious" || r.impact === "critical");
      expect(serious, JSON.stringify(serious, null, 1)).toEqual([]);
    });
