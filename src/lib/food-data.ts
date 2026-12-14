// Datos de alimentos del catálogo en el formato del diario (puro: lo usan el servidor y la vista previa).
import { CATALOG } from "@/mocks/catalog";
import type { FoodData } from "@/core/meal-log";

export const CATALOG_SOURCE = "Catálogo eat4fun (valores aproximados, sin revisión profesional)";

/** Alimentos con unidad natural (1 huevo, 1 marraqueta…). En el resto, «porción» es la porción habitual. */
const UNIT_NAMES: Record<string, string> = {
  huevo: "unidad",
  marraqueta: "unidad",
  platano: "unidad",
  manzana: "unidad",
  pan_integral: "rebanadas (2)",
};

export function catalogFood(id: string): FoodData | null {
  const f = CATALOG[id];
  if (!f) return null;
  return {
    ref: `catalog:${f.id}`,
    name: f.name,
    per100: { protein: f.per100.protein, carbs: f.per100.carbs, fat: f.per100.fat, fiber: null },
    basis: f.unit === "ml" ? "ml" : "g",
    portionGrams: f.usualPortion,
    portionName: UNIT_NAMES[f.id] ?? "porción habitual",
    source: CATALOG_SOURCE,
    estimated: false,
  };
}

