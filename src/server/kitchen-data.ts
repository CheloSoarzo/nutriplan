// Lecturas compartidas de la fase C3 (despensa, precios, sobras, comidas ya registradas). Siempre dentro de una
// transacción de la persona (RLS). Sin escrituras aquí.
import type { PoolClient } from "pg";
import { pricePer100, type PriceRow } from "@/core/budget";
import { leftoverWindow, pantryState, type Storage } from "@/core/food-safety";

export type PantryRow = { id: string; foodId: string | null; name: string; quantity: number | null; unit: "g" | "ml" | "unidad"; addedOn: string; expiresOn: string | null; status: string; location: string | null; source: string; version: number };

/** Despensa personal (household null) o la del grupo (fase C4). Nunca mezcla las dos. */
export async function pantryRows(c: PoolClient, all = false, household: string | null = null): Promise<PantryRow[]> {
  const r = await c.query(
    `select id, food_id, name, quantity, unit, to_char(added_on, 'YYYY-MM-DD') as added_on, to_char(expires_on, 'YYYY-MM-DD') as expires_on,
            status, location, source, version
       from app.pantry_item where ${household ? "household_id = $1" : "household_id is null"} ${all ? "" : "and status = 'disponible'"}
      order by expires_on nulls last, added_on desc limit 300`,
    household ? [household] : [],
  );
  return r.rows.map((x) => ({
    id: x.id,
    foodId: x.food_id,
    name: x.name,
    quantity: x.quantity == null ? null : Number(x.quantity),
    unit: x.unit,
    addedOn: x.added_on,
    expiresOn: x.expires_on,
    status: x.status,
    location: x.location,
    source: x.source,
    version: x.version,
  }));
}

/** Ids del catálogo disponibles y no vencidos (para el motor). */
export async function pantryFoodIds(c: PoolClient, today: string): Promise<string[]> {
  return [...new Set((await pantryRows(c)).filter((p) => p.foodId && pantryState(p.expiresOn, today) !== "vencido").map((p) => p.foodId!))];
}

export async function priceRows(c: PoolClient, household: string | null = null): Promise<(PriceRow & { id: string; unitLabel: string | null; store: string | null; region: string | null })[]> {
  const r = await c.query(
    `select id, food_id, name, price_clp, unit_label, grams, to_char(observed_on, 'YYYY-MM-DD') as observed_on, store, region, source
       from app.food_price where ${household ? "household_id = $1" : "household_id is null"} order by observed_on desc, created_at desc limit 500`,
    household ? [household] : [],
  );
  return r.rows.map((x) => ({
    id: x.id,
    foodId: x.food_id,
    name: x.name,
    priceClp: x.price_clp,
    unitLabel: x.unit_label,
    grams: x.grams == null ? null : Number(x.grams),
    observedOn: x.observed_on,
    store: x.store,
    region: x.region,
    source: x.source,
  }));
}

export async function userPrices(c: PoolClient): Promise<Record<string, number>> {
  return pricePer100(await priceRows(c));
}

export type LeftoverRow = {
  id: string;
  name: string;
  recipeId: string | null;
  portions: number | null;
  grams: number | null;
  preparedOn: string | null;
  storage: Storage;
  storedOn: string | null;
  thawedOn: string | null;
  status: string;
  excludeFromPlan: boolean;
  version: number;
};

export async function leftoverRows(c: PoolClient, all = false): Promise<LeftoverRow[]> {
  const r = await c.query(
    `select id, name, recipe_id, portions, grams, to_char(prepared_on, 'YYYY-MM-DD') as prepared_on, storage,
            to_char(stored_on, 'YYYY-MM-DD') as stored_on, to_char(thawed_on, 'YYYY-MM-DD') as thawed_on, status, exclude_from_plan, version
       from app.leftover ${all ? "" : "where status = 'disponible'"} order by prepared_on desc nulls last limit 100`,
  );
  return r.rows.map((x) => ({
    id: x.id,
    name: x.name,
    recipeId: x.recipe_id,
    portions: x.portions == null ? null : Number(x.portions),
    grams: x.grams == null ? null : Number(x.grams),
    preparedOn: x.prepared_on,
    storage: x.storage,
    storedOn: x.stored_on,
    thawedOn: x.thawed_on,
    status: x.status,
    excludeFromPlan: x.exclude_from_plan,
    version: x.version,
  }));
}

/** Sobras que el motor puede proponer: con receta, no excluidas y dentro de la referencia de conservación. */
export async function usableLeftovers(c: PoolClient, today: string) {
  return (await leftoverRows(c))
    .filter((l) => l.recipeId && !l.excludeFromPlan)
    .map((l) => ({ ...l, window: leftoverWindow({ preparedOn: l.preparedOn, storage: l.storage, storedOn: l.storedOn, thawedOn: l.thawedOn }, today) }))
    .filter((l) => l.window.usable);
}

/** Comidas de esta minuta ya registradas en el diario («fecha-índice»), en cualquier versión. */
export async function loggedPlanMeals(c: PoolClient, planId: string): Promise<Set<string>> {
  const r = await c.query<{ planned_meal_id: string }>("select planned_meal_id from app.meal_log where planned_meal_id like $1", [`pl-${planId}-v%`]);
  const out = new Set<string>();
  for (const x of r.rows) {
    const m = /-(\d{4}-\d{2}-\d{2}-\d+)$/.exec(x.planned_meal_id);
    if (m) out.add(m[1]);
  }
  return out;
}

export async function budgetRow(c: PoolClient): Promise<{ period: "diario" | "semanal" | "mensual"; amountClp: number; version: number } | null> {
  const r = await c.query("select period, amount_clp, version from app.food_budget");
  return r.rows[0] ? { period: r.rows[0].period, amountClp: r.rows[0].amount_clp, version: r.rows[0].version } : null;
}
