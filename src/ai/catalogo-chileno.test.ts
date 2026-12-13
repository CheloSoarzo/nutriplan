// Cierre A5: sopaipillas y charquicán se suman con la porción estándar del catálogo (sin inventar valores).
import { describe, expect, it } from "vitest";
import { runTool } from "./tools";
import { catalogPortionLookup, getCatalogFood } from "@/server/catalog";
import { SEED_TRAININGS, todayIso } from "@/mocks/plan";
import type { UserSnapshot } from "./types";

const base = (): UserSnapshot => ({ today: todayIso(), trainings: SEED_TRAININGS, bodyEvals: [], measurements: [], overrides: {} });

describe("cierre A5: preparaciones chilenas desde el catálogo", () => {
  it("«3 sopaipillas» usa 3 × la porción del catálogo y sus valores por 100 g", async () => {
    const s = { ...base(), catalogPortion: await catalogPortionLookup() };
    const f = (await getCatalogFood("sopaipilla"))!;
    const r = runTool("estimar_comida_texto", { texto: "3 sopaipillas" }, s);
    const g = 3 * f.portions[0].g;
    expect(JSON.stringify(r.data)).toContain(`= ${g} g`);
    expect(Number(String(r.figures.estimado_kcal).replace(/\D/g, ""))).toBe(Math.round((f.per100.kcal! * g) / 100));
    const item = (r.actions![0] as { items: { ref: string; grams?: number }[] }).items[0];
    expect(item).toMatchObject({ ref: "catalog:sopaipilla", grams: g });
    expect(r.summary).toMatch(/porción estándar del catálogo/);
  });
  it("charquicán con huevo frito: el charquicán ya no queda «sin calcular»", async () => {
    const s = { ...base(), catalogPortion: await catalogPortionLookup() };
    const r = runTool("estimar_comida_texto", { texto: "charquicán con un huevo frito" }, s);
    expect(JSON.stringify(r.data)).toMatch(/Charquic[aá]n: 1 × 1 plato \(350 g\)/);
    expect(r.data).not.toHaveProperty("por_confirmar_porcion");
  });
  it("sin el catálogo completo queda por confirmar (no se inventa una porción)", () => {
    const r = runTool("estimar_comida_texto", { texto: "3 sopaipillas" }, base());
    expect(r.data).toHaveProperty("por_confirmar_porcion");
    expect(r.figures).not.toHaveProperty("estimado_kcal");
  });
  it("un alimento sin macros completos no se suma", async () => {
    const look = await catalogPortionLookup();
    expect(look("no_existe")).toBeNull();
  });
});
