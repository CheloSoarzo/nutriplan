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

/** Femenino y plural del primer sustantivo, para concordar «crudo/cocido» (fase E1). */
export function agree(name: string, word: "crudo" | "cocido") {
  const first = (name.trim().split(/\s+/)[0] ?? "").toLowerCase();
  const plural = /s$/.test(first);
  const sing = plural ? first.replace(/(es|s)$/, "") : first;
  const fem = /(a|ión|dad|umbre)$/.test(sing) || /as$/.test(first);
  return `${word.slice(0, -1)}${fem ? "a" : "o"}${plural ? "s" : ""}`;
}

/** Ya dice cómo está (crudo, cocido, seco, asado, a la plancha…). */
const SAYS_STATE = /crud|cocid|sec[oa]s?\b|plancha|asad|horno|guisad|frit|revuelt|duro|pochad|preparad|parrilla|tostad|al vapor/i;

/** Categorías en que el estado cambia la cantidad (para el resto, crudo es lo obvio y no se escribe). */
const STATE_MATTERS = /^(carnes|pescados_mariscos|huevos|cereales|legumbres)$/;

/** Nombre con su estado cuando importa y no está dicho: «Huevo de gallina (crudo)», «Cebolla» (sin sufijo). */
export function nameWithState(f: Pick<PlanFood, "name" | "category" | "state" | "id">): string {
  if (SAYS_STATE.test(f.name)) return f.name;
  if (f.state !== "crudo" && f.state !== "cocido") return f.name;
  if (!STATE_MATTERS.test(f.category) && !/^(papa|camote|choclo)/.test(f.id)) return f.name;
  return `${f.name} (${agree(f.name, f.state)})`;
}

/**
 * Cantidad para cocinar (fase E1): la minuta da el peso comestible tal como se come (p. ej., arroz cocido); para
 * cocinar se necesita el peso crudo. Se estima con la composición USDA del alimento crudo y cocido (rawFactor):
 * es una estimación, no una equivalencia exacta. El huevo no cambia (factor 1) y no se informa.
 */
export function cookingAmount(foodId: string, grams: number, book: RecipeBook, foods: Catalog): { raw: PlanFood; grams: number; factor: number } | null {
  const f = foods.get(foodId);
  const rawId = book.crudo_de[foodId];
  const raw = rawId ? foods.get(rawId) : undefined;
  if (!f || !raw || f.state !== "cocido") return null;
  const factor = rawFactor(f, raw);
  if (Math.abs(factor - 1) < 0.05) return null;
  const g = grams * factor;
  return { raw, grams: g < 20 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5, factor };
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
