// Alimentos para el diario: catálogo en PostgreSQL (fase C1, ver catalog.ts) + alimentos propios de cada persona
// (RLS). Una referencia es «catalog:<id>» o «custom:<uuid>». El diario guarda la foto de los valores usados.
import type { PoolClient } from "pg";
import { parseCustomFood, type FoodData } from "@/core/meal-log";
import { normalize, scoreFood } from "@/core/food-search";
import { asUser, hasDatabase } from "./db";
import { catalogFoodData, foodCard, getCatalogFood, loadCatalog, searchCatalogFoods, toFoodData, type FoodCard } from "./catalog";
export { catalogFoodData };

type CustomRow = {
  id: string;
  name: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string | null;
  label_kcal: string | null;
  basis: "g" | "ml";
  unit_name: string | null;
  unit_grams: string | null;
  source: "etiqueta" | "persona" | "estimado";
  estimated: boolean;
};

const SOURCE_LABEL = { etiqueta: "Etiqueta del producto", persona: "Valores ingresados por ti", estimado: "Estimación tuya" };

function fromRow(r: CustomRow): FoodData & { custom: true; labelKcal: number | null } {
  return {
    ref: `custom:${r.id}`,
    name: r.name,
    per100: {
      kcal: r.label_kcal === null ? null : Number(r.label_kcal),
      protein: Number(r.protein),
      carbs: Number(r.carbs),
      fat: Number(r.fat),
      fiber: r.fiber === null ? null : Number(r.fiber),
    },
    basis: r.basis,
    portionGrams: r.unit_grams === null ? null : Number(r.unit_grams),
    portionName: r.unit_name,
    source: SOURCE_LABEL[r.source],
    estimated: r.estimated,
    custom: true,
    labelKcal: r.label_kcal === null ? null : Number(r.label_kcal),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resuelve referencias dentro de una transacción de la persona (RLS: solo ve sus alimentos propios). */
export async function resolveFoods(c: PoolClient, refs: string[]): Promise<Map<string, FoodData>> {
  const out = new Map<string, FoodData>();
  const custom: string[] = [];
  for (const ref of new Set(refs)) {
    const [kind, id] = ref.split(":");
    if (kind === "catalog") {
      // Un alimento oculto (el gel de demostración sin fuente) no se usa en registros nuevos: los antiguos guardan su foto.
      const raw = await getCatalogFood(id);
      const f = raw && !raw.hidden ? toFoodData(raw) : null;
      if (f) out.set(ref, f);
    } else if (kind === "custom" && UUID.test(id)) custom.push(id);
  }
  if (custom.length) {
    const r = await c.query<CustomRow>("select * from app.custom_food where id = any($1::uuid[])", [custom]);
    for (const row of r.rows) out.set(`custom:${row.id}`, fromRow(row));
  }
  await applyUnits(c, out);
  return out;
}

/** Peso real de una unidad que la persona corrigió (p. ej. «mi marraqueta pesa 90 g»): reemplaza la porción de la fuente. */
async function applyUnits<T extends { ref: string; portionGrams: number | null; portionName: string | null }>(c: PoolClient, foods: Map<string, T> | T[]) {
  const list = foods instanceof Map ? [...foods.values()] : foods;
  const ids = list.filter((f) => f.ref.startsWith("catalog:")).map((f) => f.ref.slice(8));
  if (!ids.length) return;
  const r = await c.query<{ food_id: string; name: string; grams: string }>("select food_id, name, grams from app.food_unit where food_id = any($1)", [ids]);
  const byId = new Map(r.rows.map((x) => [x.food_id, x]));
  for (const f of list) {
    const u = byId.get(f.ref.slice(8));
    if (u) Object.assign(f, { portionGrams: Number(u.grams), portionName: `1 ${u.name}`, userUnit: true });
  }
}

export type CustomCard = FoodData & { custom: true; labelKcal: number | null; id: string; category: "propios"; usable: true };
const customCard = (f: ReturnType<typeof fromRow>): CustomCard => ({ ...f, id: f.ref.slice(7), category: "propios", usable: true });

export type SearchResult = {
  results: (FoodCard | CustomCard)[];
  /** Solo sin texto: lo que la persona usa (favoritos, frecuentes y búsquedas recientes). */
  favorites: (FoodCard | CustomCard)[];
  frequent: (FoodCard | CustomCard)[];
  recent: string[];
};

/**
 * Busca en el catálogo y en los alimentos propios, sin IA. Los favoritos y frecuentes de la persona suben un poco
 * en el orden. Sin texto devuelve sus favoritos, frecuentes y búsquedas recientes (o el catálogo de una categoría).
 */
export async function searchFoods(userId: string, q: string, opts: { category?: string | null; limit?: number } = {}): Promise<SearchResult> {
  const term = q.slice(0, 60);
  const { byId } = await loadCatalog();
  const mine = hasDatabase()
    ? await asUser(userId, async (c) => {
        const custom = (await c.query<CustomRow>("select * from app.custom_food order by updated_at desc limit 200")).rows.map(fromRow);
        const fav = (await c.query<{ food_ref: string }>("select food_ref from app.favorite where kind = 'alimento' order by updated_at desc limit 50")).rows.map((r) => r.food_ref);
        const freq = (
          await c.query<{ food_ref: string; n: number }>(
            `select food_ref, count(*)::int as n from app.meal_log_item i join app.meal_log m on m.id = i.meal_id
              where m.consumed_on >= current_date - 90 group by food_ref order by n desc limit 20`,
          )
        ).rows;
        const recent = (await c.query<{ query: string }>("select query from app.food_search group by query order by max(created_at) desc limit 8")).rows.map((r) => r.query);
        return { custom, fav, freq, recent };
      })
    : { custom: [], fav: [] as string[], freq: [] as { food_ref: string; n: number }[], recent: [] as string[] };
  const customByRef = new Map(mine.custom.map((f) => [f.ref, f]));
  const cardOf = (ref: string) => {
    if (ref.startsWith("custom:")) {
      const f = customByRef.get(ref);
      return f ? customCard(f) : null;
    }
    const f = byId.get(ref.slice(8));
    return f && !f.hidden ? foodCard(f) : null;
  };
  const boost = new Map<string, number>();
  for (const r of mine.fav) boost.set(r.slice(8), 0.15);
  for (const r of mine.freq) boost.set(r.food_ref.slice(8), Math.max(boost.get(r.food_ref.slice(8)) ?? 0, Math.min(0.12, r.n * 0.02)));

  const limit = opts.limit ?? 30;
  const catalog = (await searchCatalogFoods(term, { category: opts.category, limit, boost })).map(foodCard);
  const custom = (opts.category && opts.category !== "propios" ? [] : mine.custom)
    .filter((f) => !normalize(term) || scoreFood(term, { id: f.ref, name: f.name, synonyms: [], category: "propios" }) > 0)
    .map(customCard);
  const results = opts.category === "propios" ? custom : [...custom, ...catalog].slice(0, limit);
  const empty = !normalize(term) && !opts.category;
  return {
    results,
    favorites: empty ? mine.fav.map(cardOf).filter((x): x is FoodCard | CustomCard => !!x) : [],
    frequent: empty ? mine.freq.map((r) => cardOf(r.food_ref)).filter((x): x is FoodCard | CustomCard => !!x) : [],
    recent: empty ? mine.recent : [],
  };
}

/** Guarda una búsqueda (solo las 30 más recientes). Se llama cuando la persona elige un resultado. */
export async function rememberSearch(userId: string, query: string, chosenRef: string | null) {
  const q = normalize(query).slice(0, 60);
  if (!q || !hasDatabase()) return;
  const ref = chosenRef && /^(catalog|custom):[A-Za-z0-9_-]{1,64}$/.test(chosenRef) ? chosenRef : null;
  await asUser(userId, async (c) => {
    await c.query("insert into app.food_search (user_id, query, chosen_ref) values ($1, $2, $3)", [userId, q, ref]);
    await c.query("delete from app.food_search where id in (select id from app.food_search order by created_at desc offset 30)");
  });
}

export async function clearSearches(userId: string) {
  if (!hasDatabase()) return;
  await asUser(userId, (c) => c.query("delete from app.food_search"));
}

/** Fichas de varios alimentos a la vez (para mostrar y calcular la vista previa en el teléfono). */
export async function foodCards(userId: string, refs: string[]): Promise<(FoodCard | CustomCard)[]> {
  const list = [...new Set(refs)].slice(0, 60);
  const { byId } = await loadCatalog();
  const out: (FoodCard | CustomCard)[] = [];
  const custom = list.filter((r) => r.startsWith("custom:") && UUID.test(r.slice(7))).map((r) => r.slice(7));
  const rows = custom.length && hasDatabase()
    ? await asUser(userId, async (c) => (await c.query<CustomRow>("select * from app.custom_food where id = any($1::uuid[])", [custom])).rows.map(fromRow))
    : [];
  for (const r of list) {
    if (r.startsWith("catalog:")) {
      const f = byId.get(r.slice(8));
      if (f) out.push(foodCard(f));
    }
  }
  if (out.length && hasDatabase()) await asUser(userId, (c) => applyUnits(c, out as (FoodCard & { ref: string; portionGrams: number | null; portionName: string | null })[]));
  return [...rows.map(customCard), ...out];
}

export type CreateFoodResult = { food: FoodData } | { problem: string; status: number };

export async function createCustomFood(userId: string, input: unknown): Promise<CreateFoodResult> {
  const parsed = parseCustomFood(input);
  if ("problem" in parsed) return { problem: parsed.problem, status: 422 };
  const f = parsed.food;
  return asUser(userId, async (c) => {
    const dup = await c.query<CustomRow>("select * from app.custom_food where lower(name) = lower($1)", [f.name]);
    if (dup.rows[0]) return { problem: `Ya tienes un alimento llamado «${dup.rows[0].name}».`, status: 409 };
    const r = await c.query<CustomRow>(
      `insert into app.custom_food (user_id, name, protein, carbs, fat, fiber, label_kcal, basis, unit_name, unit_grams, source, estimated)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning *`,
      [userId, f.name, f.protein, f.carbs, f.fat, f.fiber, f.labelKcal, f.basis, f.unitName, f.unitGrams, f.source, f.estimated],
    );
    return { food: fromRow(r.rows[0]) };
  });
}

export async function deleteCustomFood(userId: string, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  return asUser(userId, async (c) => (await c.query("delete from app.custom_food where id = $1", [id])).rowCount === 1);
}
