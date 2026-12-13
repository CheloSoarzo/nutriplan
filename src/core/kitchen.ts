// «Cocina con lo que tienes» (fase C3). Código puro y determinista, sin IA. Ordena las recetas compatibles por
// cuánto aprovechan lo que hay en la despensa, por facilidad y por cercanía a la energía de la comida.
// Un alimento vencido (según la fecha que ingresó la persona) no cuenta como disponible. Que algo esté en la despensa
// no lo hace seguro: sin fecha se pide revisarlo.
import { candidatesFor, mealFromRecipe, type Catalog, type Context, type MealTotals, type Moment, type Recipe } from "./planner";
import { pantryState, type PantryState } from "./food-safety";

export type PantryLine = { foodId: string | null; name: string; grams: number | null; expiresOn?: string | null };

export type KitchenOption = {
  recipeId: string;
  title: string;
  moments: Moment[];
  have: { foodId: string; name: string; grams: number; available: number | null; state: PantryState }[];
  missing: { foodId: string; name: string; grams: number }[];
  /** Proporción (0–1) de los ingredientes principales que ya tienes. */
  coverage: number;
  minutes: number;
  activeMinutes: number;
  difficulty: Recipe["dificultad"];
  totals: MealTotals;
  notes: string[];
};

const MINOR = new Set(["sal", "pimienta", "oregano", "comino", "aji_color", "canela", "curcuma", "curry", "agua", "te", "cafe", "perejil", "cilantro"]);

/** Ids equivalentes: el cocido y su crudo (si tienes arroz crudo, tienes para arroz cocido). */
function sameFood(id: string, crudoDe: Record<string, string>): string[] {
  const out = [id];
  if (crudoDe[id]) out.push(crudoDe[id]);
  for (const [cooked, raw] of Object.entries(crudoDe)) if (raw === id) out.push(cooked);
  return out;
}

export function cookWithWhatYouHave(
  pantry: PantryLine[],
  ctx: Context,
  today: string,
  opts: { moment?: Moment; maxActive?: number | null; targetKcal?: number | null; limit?: number } = {},
): KitchenOption[] {
  const avail = new Map<string, { grams: number | null; state: PantryState }>();
  for (const p of pantry) {
    if (!p.foodId) continue;
    const state = pantryState(p.expiresOn, today);
    if (state === "vencido") continue; // nunca se propone algo vencido
    const prev = avail.get(p.foodId);
    avail.set(p.foodId, { grams: prev?.grams == null || p.grams == null ? (p.grams ?? prev?.grams ?? null) : prev.grams + p.grams, state: prev?.state === "sin_fecha" ? "sin_fecha" : state });
  }
  const moments: Moment[] = opts.moment ? [opts.moment] : ["desayuno", "almuerzo", "once", "cena", "colacion"];
  const seen = new Set<string>();
  const out: (KitchenOption & { k: number })[] = [];
  for (const m of moments)
    for (const r of candidatesFor(m, ctx)) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      if (opts.maxActive != null && r.activo > opts.maxActive) continue;
      const have: KitchenOption["have"] = [];
      const missing: KitchenOption["missing"] = [];
      let mainTotal = 0;
      let mainHave = 0;
      for (const i of r.ingredientes) {
        const f = ctx.foods.get(i.id);
        const name = f?.name ?? i.id;
        const minor = MINOR.has(i.id);
        if (!minor) mainTotal++;
        const hit = sameFood(i.id, ctx.book.crudo_de).map((id) => [id, avail.get(id)] as const).find(([, v]) => v);
        if (hit) {
          if (!minor) mainHave++;
          have.push({ foodId: i.id, name, grams: i.g, available: hit[1]!.grams, state: hit[1]!.state });
        } else if (!minor) missing.push({ foodId: i.id, name, grams: i.g });
      }
      if (!mainHave) continue; // si no tienes nada de la receta, no es «cocinar con lo que tienes»
      const meal = mealFromRecipe(r, r.momentos[0], "12:00", 0, ctx.foods as Catalog);
      const coverage = mainTotal ? mainHave / mainTotal : 1;
      const notes: string[] = [];
      if (have.some((h) => h.state === "sin_fecha")) notes.push("Algunos ingredientes no tienen fecha de vencimiento: revisa su estado antes de usarlos.");
      if (have.some((h) => h.state === "por_vencer")) notes.push("Usa primero lo que vence pronto.");
      if (have.some((h) => h.available != null && h.available < h.grams * 0.8)) notes.push("De algunos ingredientes tienes menos de lo que pide la receta.");
      const closeness = opts.targetKcal ? Math.abs(meal.totals.kcal - opts.targetKcal) / opts.targetKcal : 0;
      const k = coverage * 3 - missing.length * 0.4 - r.activo / 30 - closeness + (have.some((h) => h.state === "por_vencer") ? 0.5 : 0);
      out.push({ recipeId: r.id, title: r.nombre, moments: r.momentos, have, missing, coverage: Math.round(coverage * 100) / 100, minutes: r.tiempo, activeMinutes: r.activo, difficulty: r.dificultad, totals: meal.totals, notes, k });
    }
  return out
    .sort((a, b) => b.k - a.k || a.recipeId.localeCompare(b.recipeId))
    .slice(0, opts.limit ?? 12)
    .map(({ k: _k, ...o }) => o);
}
