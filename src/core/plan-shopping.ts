// Consolidación de ingredientes de una minuta para la lista de compras (fase C2). Puro y sin IA.
// - Suma lo planificado por alimento en los días elegidos.
// - Las preparaciones del catálogo (ensalada chilena, pebre, salsa casera…) se separan en sus ingredientes.
// - Lo cocido se pasa a crudo con la razón de nutrientes USDA (estimación, se marca así).
// - Huevos, frutas y panes se cuentan en unidades con el peso de la porción de la fuente.
// No inventa tamaños de envase: la «cantidad comercial» es la cantidad a comprar redondeada, no un formato.
import type { PlanDayOut, PlanFood, RecipeBook, Catalog } from "./planner";

export const SHOP_CATEGORIES = [
  "Frutas y verduras",
  "Carnes",
  "Pescados y mariscos",
  "Lácteos",
  "Huevos",
  "Cereales",
  "Legumbres",
  "Panadería",
  "Condimentos",
  "Otros",
] as const;
export type ShopCategory = (typeof SHOP_CATEGORIES)[number];

const CATEGORY: Record<string, ShopCategory> = {
  frutas: "Frutas y verduras",
  verduras: "Frutas y verduras",
  carnes: "Carnes",
  pescados_mariscos: "Pescados y mariscos",
  lacteos: "Lácteos",
  huevos: "Huevos",
  cereales: "Cereales",
  legumbres: "Legumbres",
  panes: "Panadería",
  condimentos: "Condimentos",
};
export const shopCategory = (f: Pick<PlanFood, "category">): ShopCategory => CATEGORY[f.category] ?? "Otros";

export type ShopNeed = {
  foodId: string;
  name: string;
  category: ShopCategory;
  /** Cantidad en la minuta (cocida o lista para comer), sumada. */
  cookedGrams: number;
  /** Cantidad a comprar en g o ml (cruda si aplica). */
  buyGrams: number;
  basis: "g" | "ml";
  /** Unidades a comprar (huevos, frutas, panes), si aplica. */
  units: number | null;
  unitLabel: string | null;
  /** true si se pasó de cocido a crudo (estimación). */
  estimated: boolean;
  /** Texto para mostrar, p. ej. «6 unidades (≈ 300 g)» o «1,2 kg». */
  qtyText: string;
  /** Alimentos de la minuta que originan esta línea. */
  from: string[];
};

const fmt = (n: number) => n.toLocaleString("es-CL", { maximumFractionDigits: 1 });

/** Razón crudo/cocido con nutrientes USDA. El huevo no cambia de peso comestible al cocerse: 1. */
export function rawFactor(cooked: PlanFood, raw: PlanFood): number {
  if (cooked.category === "huevos" && raw.category === "huevos") return 1;
  const anchor =
    /carnes|pescados|huevos/.test(cooked.category) ? "protein" : /cereales|legumbres/.test(cooked.category) || /papa|camote|choclo/.test(cooked.id) ? "carbs" : "kcal";
  const a = cooked.per100[anchor] ?? 0;
  const b = raw.per100[anchor] ?? 0;
  if (!a || !b) return 1;
  return Math.min(4, Math.max(0.25, a / b));
}

export function qtyText(grams: number, basis: "g" | "ml"): string {
  const unit = basis === "ml" ? ["ml", "L"] : ["g", "kg"];
  if (grams >= 1000) return `${fmt(Math.ceil(grams / 100) / 10)} ${unit[1]}`;
  if (grams < 20) return `${Math.max(1, Math.ceil(grams))} ${unit[0]}`;
  return `${Math.ceil(grams / 10) * 10} ${unit[0]}`;
}

function countUnit(f: PlanFood): { g: number; label: string } | null {
  if (!/^(huevos|frutas|panes)$/.test(f.category) && !/^(marraqueta|hallulla|pan_amasado|palta|limon|cebolla|tomate|pimenton_rojo|pimenton_verde|zanahoria)$/.test(f.id)) return null;
  const p =
    f.portions.find((x) => /^1 unidad mediana$/.test(x.name)) ??
    f.portions.find((x) => /^1 unidad$/.test(x.name)) ??
    f.portions.find((x) => /^1 unidad grande$/.test(x.name)) ??
    f.portions.find((x) => /^1 (marraqueta|hallulla|pan amasado)\b/.test(x.name));
  if (!p) return null;
  return { g: p.g, label: p.name.replace(/^1 /, "") };
}

/** «3 unidades (≈ 340 g)»: el peso es el de la fuente; la unidad real puede variar. */
export const unitsText = (units: number, grams: number, basis: "g" | "ml") => `${units} ${units === 1 ? "unidad" : "unidades"} (≈ ${qtyText(grams, basis)})`;

export type ShopRange = { from?: string; to?: string };

/** Necesidades de compra para los días de la minuta dentro del rango. */
export function consolidate(days: PlanDayOut[], book: RecipeBook, foods: Catalog, range: ShopRange = {}): ShopNeed[] {
  const cooked = new Map<string, number>();
  const ready = new Set(book.compra?.listo ?? []);
  const estimatedFrom = new Set<string>();
  const add = (id: string, g: number, depth = 0) => {
    const f = foods.get(id);
    // Preparación casera sin receta en el catálogo (puré): se compran sus ingredientes con fracciones estimadas.
    const split = book.compra?.desglose?.[id];
    if (split && depth < 3) {
      for (const p of split.partes) {
        add(p.id, g * p.frac, depth + 1);
        estimatedFrom.add(p.id);
      }
      return;
    }
    // Preparación del catálogo con receta: se compran sus ingredientes (proporcionales al rendimiento), salvo lo
    // que se compra hecho (pan, empanadas, sopaipillas).
    if (f?.ingredients?.length && depth < 3 && !ready.has(id)) {
      const total = f.yieldG || f.ingredients.reduce((a, i) => a + i.g, 0);
      if (total > 0) {
        for (const i of f.ingredients) if (i.id !== "agua" && i.id !== "sal") add(i.id, (i.g * g) / total, depth + 1);
        return;
      }
    }
    cooked.set(id, (cooked.get(id) ?? 0) + g);
  };
  for (const d of days) {
    if ((range.from && d.date < range.from) || (range.to && d.date > range.to)) continue;
    for (const m of d.meals) for (const it of m.items) add(it.foodId, it.grams);
  }
  const lines = new Map<string, ShopNeed>();
  for (const [id, g] of cooked) {
    const f = foods.get(id);
    if (!f) continue;
    const rawId = book.crudo_de[id];
    const raw = rawId ? foods.get(rawId) : undefined;
    const buy = raw ?? f;
    const grams = raw ? g * rawFactor(f, raw) : g;
    const prev = lines.get(buy.id);
    const total = (prev?.buyGrams ?? 0) + grams;
    const cu = countUnit(buy);
    const units = cu ? Math.max(1, Math.ceil(total / cu.g - 0.15)) : null;
    lines.set(buy.id, {
      foodId: buy.id,
      name: buy.name,
      category: shopCategory(buy),
      cookedGrams: (prev?.cookedGrams ?? 0) + g,
      buyGrams: Math.round(total),
      basis: buy.basis,
      units,
      unitLabel: cu ? cu.label : null,
      // El huevo no se estima (mismo peso comestible); lo que viene de un desglose estimado (puré) sí.
      estimated: (prev?.estimated ?? false) || (!!raw && rawFactor(f, raw) !== 1) || estimatedFrom.has(id),
      qtyText: cu && units ? unitsText(units, total, buy.basis) : qtyText(total, buy.basis),
      from: [...new Set([...(prev?.from ?? []), id])],
    });
  }
  return [...lines.values()].sort(
    (a, b) => SHOP_CATEGORIES.indexOf(a.category) - SHOP_CATEGORIES.indexOf(b.category) || a.name.localeCompare(b.name, "es"),
  );
}
