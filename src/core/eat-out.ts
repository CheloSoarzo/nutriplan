// «Voy a comer afuera» (fase C3). Sin IA y sin inventar datos de restaurantes: los valores son estimaciones con
// platos tipo del catálogo eat4fun (USDA y recetas de referencia), siempre marcadas como estimación. No se garantiza
// ausencia de alérgenos en locales externos y no se recomienda saltarse comidas para compensar.
import { isRecommendable, type FoodRules } from "./restrictions";
import { itemOf, totalsOf, type Catalog, type MealTotals, type PlanItem } from "./planner";

export const PLACES = {
  restaurante: "Restaurante",
  comida_rapida: "Comida rápida",
  asado: "Asado",
  familiar: "Comida familiar",
  celebracion: "Celebración",
  delivery: "Delivery",
  casino: "Casino de empresa",
  otro: "Otro",
} as const;
export type Place = keyof typeof PLACES;

/** Platos tipo por lugar (ids del catálogo y gramos comestibles de una porción habitual). */
const TYPICAL: Record<Place, { title: string; items: [string, number][] }[]> = {
  restaurante: [
    { title: "Pollo a la plancha con arroz y ensalada", items: [["pechuga_pollo_asada", 150], ["arroz", 150], ["ensalada", 150]] },
    { title: "Pescado con papas cocidas y ensalada", items: [["corvina_cocida", 150], ["papa", 180], ["ensalada", 150]] },
    { title: "Lomo a lo pobre", items: [["lomo_vetado_plancha", 180], ["papas_fritas", 150], ["huevo_frito", 92], ["cebolla", 40]] },
    { title: "Cazuela de vacuno", items: [["cazuela_vacuno", 550]] },
  ],
  comida_rapida: [
    { title: "Hamburguesa con papas fritas", items: [["hamburguesa_rapida", 200], ["papas_fritas", 110]] },
    { title: "Nuggets de pollo con ensalada", items: [["nuggets_pollo", 150], ["ensalada", 150]] },
    { title: "Completo italiano", items: [["completo_italiano", 225]] },
    { title: "Pizza de queso (2 trozos)", items: [["pizza_queso", 210]] },
  ],
  asado: [
    { title: "Carne asada con ensalada chilena y marraqueta", items: [["asado_tira_cocido", 150], ["ensalada", 150], ["marraqueta", 50]] },
    { title: "Pollo asado con ensalada y papas", items: [["trutro_pollo_asado", 150], ["ensalada", 150], ["papa", 150]] },
    { title: "Choripán (vienesa en pan) con pebre", items: [["vienesa", 50], ["marraqueta", 100], ["pebre", 30]] },
  ],
  familiar: [
    { title: "Porotos", items: [["porotos", 350]] },
    { title: "Cazuela de ave", items: [["cazuela_pollo", 550]] },
    { title: "Pastel de choclo", items: [["pastel_choclo", 450]] },
    { title: "Charquicán", items: [["charquican", 350]] },
  ],
  celebracion: [
    { title: "Empanada de pino", items: [["empanada_pino", 250]] },
    { title: "Asado con ensalada", items: [["asado_tira_cocido", 150], ["ensalada", 150]] },
    { title: "Trozo de torta", items: [["torta_chocolate", 95]] },
  ],
  delivery: [
    { title: "Pizza de queso (2 trozos)", items: [["pizza_queso", 210]] },
    { title: "Hamburguesa con papas fritas", items: [["hamburguesa_rapida", 200], ["papas_fritas", 110]] },
    { title: "Pollo con arroz", items: [["pollo_asado_sin_piel", 150], ["arroz", 180]] },
  ],
  casino: [
    { title: "Pollo con arroz y ensalada", items: [["pechuga_pollo_asada", 140], ["arroz", 160], ["ensalada", 150]] },
    { title: "Lentejas", items: [["lentejas", 300]] },
    { title: "Pescado con puré", items: [["corvina_cocida", 140], ["pure_papas", 200]] },
    { title: "Porotos con riendas", items: [["porotos", 350]] },
  ],
  otro: [],
};

export const PLACE_TIPS: Record<Place, string> = {
  restaurante: "Pide como te guste; si quieres algo más liviano, la ensalada o las verduras como acompañamiento suman volumen.",
  comida_rapida: "Disfrútala sin culpa. Agua o bebida sin azúcar acompañan bien; no hace falta saltarse otra comida.",
  asado: "Sirve primero ensalada y elige un par de trozos de carne; la carne debe estar bien cocida (no te fíes solo del color).",
  familiar: "Comer en familia también es parte de comer bien. Sírvete una porción habitual y disfruta.",
  celebracion: "Es un día especial: elige lo que más te guste y no compenses después saltándote comidas.",
  delivery: "Revisa si el local informa ingredientes; con alergias, pregunta siempre antes de pedir.",
  casino: "Los casinos suelen tener plato de fondo, ensalada y postre: arma tu bandeja con lo que te acomode.",
  otro: "Cuéntanos qué hay en el menú y te mostramos una estimación de cada opción.",
};

export type EatOutOption = {
  title: string;
  items: PlanItem[];
  totals: MealTotals;
  /** Siempre true: son valores de referencia, no del local. */
  estimated: true;
  fit: "cercana" | "mas" | "menos" | null;
  warnings: string[];
  blocked: boolean;
};

export const ALLERGEN_NOTE = "No podemos garantizar la ausencia de alérgenos ni la contaminación cruzada en un local: si tienes una alergia, pregunta siempre.";
export const ESTIMATE_NOTE = "Estimación con platos tipo del catálogo eat4fun (USDA y recetas de referencia), no con datos del local. El plato real puede variar.";

export function eatOutOptions(
  dishes: { title: string; items: [string, number][] }[],
  foods: Catalog,
  rules: FoodRules,
  target: { kcal: number; protein: number } | null,
): EatOutOption[] {
  const out: EatOutOption[] = [];
  for (const d of dishes) {
    const items = d.items.map(([id, g]) => foods.get(id) && itemOf(foods.get(id)!, g)).filter((x): x is PlanItem => !!x);
    if (!items.length) continue;
    const totals = totalsOf(items);
    const warnings: string[] = [];
    let blocked = false;
    for (const it of items)
      if (!isRecommendable(it.foodId, rules)) {
        if (rules.blocked[it.foodId]) blocked = true;
        warnings.push(`${it.name}: ${rules.blocked[it.foodId] ?? "puede contener alérgenos que declaraste (información incompleta)"}`);
      }
    const ratio = target?.kcal ? totals.kcal / target.kcal : null;
    const fit = ratio == null ? null : ratio < 0.8 ? "menos" : ratio > 1.25 ? "mas" : "cercana";
    out.push({ title: d.title, items, totals, estimated: true, fit, warnings, blocked });
  }
  // Primero lo compatible y más cercano a la comida planificada; lo bloqueado al final (se muestra, no se sugiere).
  return out.sort((a, b) => Number(a.blocked) - Number(b.blocked) || Math.abs((a.totals.kcal - (target?.kcal ?? a.totals.kcal))) - Math.abs((b.totals.kcal - (target?.kcal ?? b.totals.kcal))));
}

export const typicalFor = (p: Place) => TYPICAL[p];
