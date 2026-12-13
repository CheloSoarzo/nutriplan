import type { Food } from "@/core/nutrition";
import { PLAN_FOODS } from "@/lib/plan-foods.generated";

// Alimentos que usa la minuta de ejemplo. Desde la fase C1 sus valores salen del catálogo verificable
// (USDA FoodData Central o recetas de referencia; ver db/catalog). Solo «gel» sigue siendo un valor de
// demostración sin fuente, marcado así en el catálogo. La porción habitual es la de la minuta de ejemplo.
const USUAL_PORTION: Record<string, number> = { avena: 60, leche: 250, platano: 120, nueces: 15, pollo: 150, arroz: 150, ensalada: 150, palta: 50, aceite: 5, marraqueta: 100, huevo: 55, yogur: 170, salmon: 150, quinoa: 150, papa: 200, brocoli: 120, porotos: 350, lentejas: 300, carne: 150, pan_integral: 60, pavo: 40, queso: 40, manzana: 150, fideos: 200, salsa_tomate: 100, bebida_isotonica: 500, gel: 40 };

export const CATALOG: Record<string, Food> = Object.fromEntries(
  Object.values(PLAN_FOODS).map((f) => [
    f.id,
    {
      id: f.id,
      name: f.name,
      per100: { kcal: f.per100.kcal, protein: f.per100.protein, carbs: f.per100.carbs, fat: f.per100.fat },
      usualPortion: USUAL_PORTION[f.id] ?? f.portion ?? 100,
      ...(f.unit === "ml" ? { unit: "ml" as const } : {}),
    },
  ]),
);

export function food(id: keyof typeof CATALOG | string): Food {
  const f = CATALOG[id];
  if (!f) throw new Error(`Alimento no encontrado en el catálogo de la minuta: ${id}`);
  return f;
}
