// Fase E1: correcciones finales de documentos y coherencia entre minuta, lista de compras y meal prep.
// - medidas caseras en plural y redondeo según tamaño; estado crudo/cocido con concordancia y solo donde importa;
// - cantidad para comer (cocida), para cocinar (cruda estimada) y para comprar, con la MISMA regla en los tres;
// - tabla de rendimientos crudo/cocido por alimento con sus identificadores FDC (E1_RENDIMIENTOS=1 la escribe).
import { describe, expect, it } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { measureOf, pluralMeasure, type Catalog, type PlanDayOut, type PlanFood, type RecipeBook } from "./planner";
import { agree, consolidate, cookingAmount, nameWithState, rawFactor } from "./plan-shopping";
import { planMealPrep, prepItemText } from "./meal-prep";
import { cookingLine, versionText } from "@/server/plan-pdf";

const root = process.cwd();
type F = PlanFood & { hidden?: boolean; planningOk: boolean; sourceName?: string | null; source?: { fdcId?: number; dataset?: string } | null };
const raw = JSON.parse(readFileSync(path.join(root, "db/catalog/catalogo.json"), "utf8")) as { version: string; foods: F[] };
const book = JSON.parse(readFileSync(path.join(root, "db/catalog/recetas-minuta.json"), "utf8")) as RecipeBook;
const byId = new Map(raw.foods.map((f) => [f.id, f as PlanFood]));
const foods: Catalog = { get: (id) => byId.get(id) };
const get = (id: string) => byId.get(id)!;

describe("E1 · medidas caseras", () => {
  it("plural de sustantivo y adjetivos hasta la preposición", () => {
    expect(pluralMeasure("plato hondo")).toBe("platos hondos");
    expect(pluralMeasure("taza en rebanadas")).toBe("tazas en rebanadas");
    expect(pluralMeasure("unidad mediana")).toBe("unidades medianas");
    expect(pluralMeasure("rebanada de molde")).toBe("rebanadas de molde");
    expect(pluralMeasure("porción")).toBe("porciones");
  });

  it("redondeo según tamaño: sin «29½ hojas»", () => {
    const lechuga = get("lechuga_costina");
    const m = measureOf(lechuga, 178);
    if (m) expect(m).not.toMatch(/\d+½ hojas/);
  });
});

describe("E1 · estado crudo/cocido", () => {
  it("concordancia en género y número", () => {
    expect(agree("Cebolla", "crudo")).toBe("cruda");
    expect(agree("Huevo de gallina", "crudo")).toBe("crudo");
    expect(agree("Lentejas", "cocido")).toBe("cocidas");
    expect(agree("Garbanzos", "cocido")).toBe("cocidos");
  });

  it("solo donde cambia la cantidad y sin repetir lo que el nombre ya dice", () => {
    expect(nameWithState(get("cebolla"))).toBe(get("cebolla").name);
    expect(nameWithState(get("huevo"))).toMatch(/\(crudo\)$|crudo$/);
    expect(nameWithState(get("arroz"))).toBe("Arroz blanco cocido");
    for (const f of raw.foods) expect(nameWithState(f), f.id).not.toMatch(/\(preparad[oa]\)|cocid[oa]s? \(cocid|crud[oa]s? \(crud/);
  });

  it("versión de catálogo: nunca «Catálogo x»", () => {
    expect(versionText("x")).toBe("sin versión registrada");
    expect(versionText(raw.version)).toBe(raw.version);
    expect(versionText(book.version)).toBe(book.version);
  });
});

describe("E1 · coherencia minuta ↔ cocinar ↔ comprar ↔ meal prep", () => {
  const mealOf = (items: [string, number][]) => ({
    idx: 0, slot: "almuerzo", label: "Almuerzo", time: "13:30", recipeId: null, title: "Prueba", locked: false, minutes: 30, activeMinutes: 20, instructions: [], note: null,
    totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null },
    items: items.map(([foodId, grams]) => ({ foodId, name: get(foodId).name, grams, basis: get(foodId).basis, state: get(foodId).state, measure: null, kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null })),
  });

  it("el peso crudo para cocinar es el mismo que la lista de compras estima", () => {
    const meal = mealOf([["arroz", 300], ["carne_molida_10_cocida", 240], ["lentejas_cocidas", 400], ["huevo_duro", 100], ["cebolla", 80]]);
    const days = [{ date: "2026-12-14", meals: [meal] }] as unknown as PlanDayOut[];
    const buy = new Map(consolidate(days, book, foods).map((l) => [l.foodId, l]));
    for (const it of meal.items) {
      const c = cookingAmount(it.foodId, it.grams, book, foods);
      if (!c) continue;
      const line = buy.get(c.raw.id)!;
      expect(line, it.foodId).toBeDefined();
      // Mismo factor: la diferencia es solo el redondeo (cocinar a 5 g; comprar hacia arriba a 10 g).
      expect(Math.abs(line.buyGrams - c.grams), it.foodId).toBeLessThanOrEqual(3);
    }
    // El huevo no cambia de peso comestible y la cebolla no se cocina antes de comprar: no llevan «para cocinar».
    expect(cookingAmount("huevo_duro", 100, book, foods)).toBeNull();
    expect(cookingAmount("cebolla", 80, book, foods)).toBeNull();
    const line = cookingLine(meal as never, { book, foods })!;
    expect(line).toMatch(/^Para cocinar \(peso crudo estimado/);
    expect(line).toMatch(/arroz blanco grano largo crudo ≈ \d+ g/);
    expect(line).toMatch(/lentejas secas ≈ \d+ g/);
  });

  it("meal prep informa cocido y crudo estimado con la misma regla", () => {
    const meal = { ...mealOf([["lentejas_cocidas", 400], ["arroz", 300]]), recipeId: book.recetas.find((r) => r.ingredientes.some((i) => i.id === "lentejas_cocidas"))?.id ?? null };
    const days = ["2026-12-14", "2026-12-15"].map((date) => ({ date, meals: [meal] })) as unknown as PlanDayOut[];
    const prep = planMealPrep(days, book, foods, { cookDays: ["2026-12-14"], minutes: 600, maxPreps: 8, freeze: false, daily: false });
    const items = prep.sessions.flatMap((s) => s.tasks.flatMap((t) => t.items));
    for (const i of items) {
      const c = cookingAmount(i.foodId, i.grams, book, foods);
      expect(i.raw?.grams ?? null, i.foodId).toBe(c ? cookingAmount(i.foodId, i.grams, book, foods)!.grams : null);
      if (i.raw) expect(prepItemText(i)).toMatch(/ g \(≈ [\d.]+ g de /);
      // Miles con punto, como en el resto de los documentos (fase E1).
      expect(prepItemText({ ...i, grams: 1100 })).toContain("1.100 g");
    }
  });
});

describe("E1 · tabla de rendimientos crudo/cocido", () => {
  const rows = Object.entries(book.crudo_de)
    .map(([cookedId, rawId]) => ({ cooked: byId.get(cookedId) as F | undefined, raw: byId.get(rawId) as F | undefined }))
    .filter((r): r is { cooked: F; raw: F } => !!r.cooked && !!r.raw);

  it("cada par tiene fuente USDA identificable y un factor dentro de rangos documentados", () => {
    expect(rows.length).toBeGreaterThan(60);
    for (const { cooked, raw: r } of rows) {
      const k = rawFactor(cooked, r);
      // Rangos amplios por grupo (no son el valor, solo detectan errores de mapeo): cereales y legumbres secas
      // absorben agua (crudo < cocido); carnes y pescados pierden agua (crudo > cocido).
      if (/cereales|legumbres/.test(cooked.category)) expect(k, cooked.id).toBeLessThan(0.75);
      // Excepción documentada: la jaiba cocida de USDA casi no concentra proteína (0,99): se marca para revisión.
      if (/carnes|pescados/.test(cooked.category)) expect(k, cooked.id).toBeGreaterThan(0.95);
      expect(k, cooked.id).toBeGreaterThanOrEqual(0.25);
      expect(k, cooked.id).toBeLessThanOrEqual(4);
    }
  });

  it("documento de rendimientos (E1_RENDIMIENTOS=1)", () => {
    if (!process.env.E1_RENDIMIENTOS) return;
    const anchor = (f: F) => (/carnes|pescados|huevos/.test(f.category) ? "proteína" : /cereales|legumbres/.test(f.category) || /papa|camote|choclo/.test(f.id) ? "carbohidratos" : "energía");
    const fdc = (f: F) => (f.source?.fdcId ? `[${f.source.fdcId}](https://fdc.nal.usda.gov/food-details/${f.source.fdcId}/nutrients)` : "receta eat4fun");
    const lines = [
      "# Rendimientos crudo/cocido usados por eat4fun (fase E1)",
      "",
      `Catálogo ${raw.version} · recetas ${book.version}. Generado por src/core/e1.test.ts (E1_RENDIMIENTOS=1).`,
      "",
      "**Qué es:** el peso crudo para cocinar y para comprar se estima con la razón entre el contenido de un nutriente estable",
      "en el alimento cocido y en el crudo (USDA FoodData Central, SR Legacy, CC0): proteína para carnes, pescados y huevos;",
      "carbohidratos para cereales, legumbres y tubérculos; energía para el resto. `crudo = cocido × factor`.",
      "",
      "**Qué no es:** no es una medición de rendimiento ni una equivalencia exacta. Supone que el nutriente se conserva al",
      "cocinar (las pérdidas reales de proteína o almidón son pequeñas, pero existen) y que el crudo y el cocido de USDA son",
      "comparables (mismo corte o variedad). El rendimiento real cambia con el corte, el tiempo y el método (±20 %). Una",
      "fuente específica por alimento (p. ej., USDA Table of Cooking Yields for Meat and Poultry, 2014) queda como revisión",
      "pendiente del paquete nutricional: el dominio de esa tabla no está autorizado para este entorno.",
      "",
      "| Alimento en la minuta (cocido) | FDC cocido | Alimento crudo | FDC crudo | Nutriente ancla | Factor crudo/cocido |",
      "|---|---|---|---|---|---|",
      ...rows.map(({ cooked, raw: r }) => `| ${cooked.name} | ${fdc(cooked)} | ${r.name} | ${fdc(r)} | ${anchor(cooked)} | ${rawFactor(cooked, r).toFixed(2).replace(".", ",")} |`),
      "",
      "## Para revisión profesional",
      "",
      "Factores cercanos a 1 en carnes y pescados (no hay pérdida de agua según los datos USDA usados; eat4fun no muestra",
      "«para cocinar» cuando el factor está entre 0,95 y 1,05):",
      "",
      ...rows
        .filter(({ cooked, raw: r }) => /carnes|pescados/.test(cooked.category) && Math.abs(rawFactor(cooked, r) - 1) < 0.1)
        .map(({ cooked, raw: r }) => `- ${cooked.name} (${rawFactor(cooked, r).toFixed(2).replace(".", ",")}).`),
      "",
    ];
    writeFileSync(process.env.E1_RENDIMIENTOS, lines.join("\n"));
  });
});
