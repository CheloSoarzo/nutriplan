// Diario de comidas en PostgreSQL (fase B). Todo cálculo definitivo se hace aquí: el teléfono solo dice qué
// alimento y cuánto. Cada escritura es una transacción con RLS (asUser), con clave de idempotencia (un doble toque
// o un reintento no duplica) y con versión (una edición desde un dispositivo desactualizado no pisa otra).
import type { PoolClient } from "pg";
import {
  dayBalance,
  gramsFor,
  itemNutrients,
  slotFromPlan,
  sumNutrients,
  type DayBalance,
  type FoodData,
  type ItemInput,
  type MealInput,
  type Nutrients,
  type Origin,
  type Slot,
  type Unit,
} from "@/core/meal-log";
import { sanitizeBody, type BodyProfile } from "@/core/targets";
import { rulesFor } from "@/core/restrictions";
import { isIsoDate, appTimeZone } from "@/core/dates";
import type { DayType, Macros } from "@/core/nutrition";
import type { Training } from "@/core/day-type";
import { buildDay, type PlannedMeal } from "@/mocks/plan";
import { asUser } from "./db";
import { privateJson } from "./session";
import { catalogFoodData, resolveFoods } from "./foods";
import { readPreferences } from "./preferences";
import { plannedMealIn } from "./plans";
import { baseForDay, dayTarget } from "./day-target";
import { listWater, type WaterEntry } from "./water";
import type { UserState } from "./user-state";

export type MealItemView = {
  position: number;
  ref: string;
  name: string;
  grams: number;
  quantity: number | null;
  unit: Unit;
  per100: FoodData["per100"];
  source: string;
  estimated: boolean;
} & Nutrients;

export type MealView = {
  id: string;
  date: string;
  time: string | null;
  slot: Slot;
  origin: Origin;
  plannedMealId: string | null;
  title: string | null;
  totals: Nutrients;
  fiberComplete: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
  items: MealItemView[];
};

export class MealError extends Error {
  constructor(
    public status: number,
    message: string,
    public current?: MealView | null,
  ) {
    super(message);
  }
}

const n = (v: string | number | null) => (v === null ? null : Number(v));

type MealRow = {
  id: string;
  consumed_on: string;
  consumed_time: string | null;
  slot: Slot;
  origin: Origin;
  planned_meal_id: string | null;
  title: string | null;
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string | null;
  fiber_complete: boolean;
  version: number;
  created_at: Date;
  updated_at: Date;
};
type ItemRow = {
  meal_id: string;
  position: number;
  food_ref: string;
  name: string;
  grams: string;
  quantity: string | null;
  unit: Unit;
  per100: FoodData["per100"];
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string | null;
  source: string;
  estimated: boolean;
};

const MEAL_COLS = `id, to_char(consumed_on, 'YYYY-MM-DD') as consumed_on, to_char(consumed_time, 'HH24:MI') as consumed_time,
  slot, origin, planned_meal_id, title, kcal, protein, carbs, fat, fiber, fiber_complete, version, created_at, updated_at`;

function view(m: MealRow, items: ItemRow[]): MealView {
  return {
    id: m.id,
    date: m.consumed_on,
    time: m.consumed_time,
    slot: m.slot,
    origin: m.origin,
    plannedMealId: m.planned_meal_id,
    title: m.title,
    totals: { kcal: Number(m.kcal), protein: Number(m.protein), carbs: Number(m.carbs), fat: Number(m.fat), fiber: n(m.fiber) },
    fiberComplete: m.fiber_complete,
    version: m.version,
    createdAt: m.created_at.toISOString(),
    updatedAt: m.updated_at.toISOString(),
    items: items
      .filter((i) => i.meal_id === m.id)
      .sort((a, b) => a.position - b.position)
      .map((i) => ({
        position: i.position,
        ref: i.food_ref,
        name: i.name,
        grams: Number(i.grams),
        quantity: n(i.quantity),
        unit: i.unit,
        per100: i.per100,
        source: i.source,
        estimated: i.estimated,
        kcal: Number(i.kcal),
        protein: Number(i.protein),
        carbs: Number(i.carbs),
        fat: Number(i.fat),
        fiber: n(i.fiber),
      })),
  };
}

async function loadMeals(c: PoolClient, where: string, args: unknown[]): Promise<MealView[]> {
  const meals = await c.query<MealRow>(
    `select ${MEAL_COLS} from app.meal_log where ${where} order by consumed_on, consumed_time nulls last, created_at`,
    args,
  );
  if (!meals.rows.length) return [];
  const items = await c.query<ItemRow>(
    "select meal_id, position, food_ref, name, grams, quantity, unit, per100, kcal, protein, carbs, fat, fiber, source, estimated from app.meal_log_item where meal_id = any($1::uuid[])",
    [meals.rows.map((m) => m.id)],
  );
  return meals.rows.map((m) => view(m, items.rows));
}

export async function listMeals(userId: string, from: string, to: string): Promise<MealView[]> {
  return asUser(userId, (c) => loadMeals(c, "consumed_on between $1 and $2", [from, to]));
}

async function getMealIn(c: PoolClient, id: string): Promise<MealView | null> {
  if (!UUID.test(id)) return null;
  return (await loadMeals(c, "id = $1", [id]))[0] ?? null;
}

export async function getMeal(userId: string, id: string) {
  return asUser(userId, (c) => getMealIn(c, id));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Computed = { items: (ItemInput & { food: FoodData; grams: number; nutr: Nutrients })[]; totals: ReturnType<typeof sumNutrients> };

/** Calcula cada ítem con los datos del servidor. Un alimento desconocido detiene todo (nunca se asume cero). */
async function compute(c: PoolClient, items: ItemInput[]): Promise<Computed> {
  const foods = await resolveFoods(c, items.map((i) => i.ref));
  const out: Computed["items"] = [];
  for (const it of items) {
    const food = foods.get(it.ref);
    if (!food) throw new MealError(422, "Hay un alimento que no existe o no es tuyo. Búscalo o créalo de nuevo.");
    const grams = gramsFor(food, it.quantity, it.unit);
    if (grams === null) throw new MealError(422, `«${food.name}» no tiene una porción definida: indica los gramos.`);
    if (grams > 5000) throw new MealError(422, "Revisa las cantidades.");
    out.push({ ...it, food, grams: Math.round(grams * 10) / 10, nutr: itemNutrients(food, grams) });
  }
  return { items: out, totals: sumNutrients(out.map((i) => i.nutr)) };
}

async function writeItems(c: PoolClient, userId: string, mealId: string, comp: Computed) {
  await c.query("delete from app.meal_log_item where meal_id = $1", [mealId]);
  let pos = 0;
  for (const it of comp.items) {
    await c.query(
      `insert into app.meal_log_item (meal_id, user_id, position, food_ref, name, grams, quantity, unit, per100, kcal, protein, carbs, fat, fiber, source, estimated)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [
        mealId,
        userId,
        pos++,
        it.food.ref,
        it.food.name.slice(0, 80),
        it.grams,
        it.unit === "g" || it.unit === "ml" ? null : it.quantity,
        it.unit,
        JSON.stringify(it.food.per100),
        it.nutr.kcal,
        it.nutr.protein,
        it.nutr.carbs,
        it.nutr.fat,
        it.nutr.fiber,
        it.food.source.slice(0, 80),
        it.food.estimated,
      ],
    );
  }
}

/** Lo que el servidor sabe de la persona para armar su plan (entrenamientos, cambios, reglas y perfil). */
export async function loadPlanContext(c: PoolClient, today: string) {
  const r = await c.query<{ data: UserState }>("select data from app.user_state");
  const state = r.rows[0]?.data ?? {};
  const checked = state.body ? sanitizeBody(state.body, today) : null;
  const body: BodyProfile | null = checked && "body" in checked ? checked.body : null;
  return {
    state,
    body,
    trainings: (Array.isArray(state.trainings) ? state.trainings : []) as Training[],
    overrides: (state.overrides && typeof state.overrides === "object" ? state.overrides : {}) as Record<string, PlannedMeal>,
    // Preferencias del selector (fase C1): alergias, intolerancias, patrones y gustos, además del perfil.
    rules: rulesFor(body, (await readPreferences(c)).items),
  };
}

/** Comida del plan tal como la arma el servidor (no se confía en lo que diga el teléfono). */
async function plannedMeal(c: PoolClient, userId: string, date: string, mealId: string, today: string) {
  // Fase C2: comida de una minuta guardada (versión exacta). Se usa la foto de esa versión, no el catálogo de hoy.
  if (mealId.startsWith("pl-")) {
    const found = await plannedMealIn(c, mealId);
    if (!found || found.date !== date) throw new MealError(404, "Esa comida ya no está en tu minuta. Regístrala a mano.");
    return { title: found.meal.title, slot: found.meal.label, items: found.meal.items.map((i) => ({ foodId: i.foodId, grams: i.grams })) };
  }
  const ctx = await loadPlanContext(c, today);
  const base = await baseForDay(c, userId, date, today, ctx.body);
  if (!base) throw new MealError(422, "No hay un plan calculado para ese día.");
  const day = buildDay(date, ctx.trainings, ctx.overrides, base, ctx.rules);
  const meal = day.meals.find((m) => m.id === mealId);
  if (!meal || meal.free) throw new MealError(404, "Esa comida ya no está en tu plan. Regístrala a mano.");
  return meal;
}

export type CreateResult = { meal: MealView; duplicate: boolean };

export async function createMeal(userId: string, input: MealInput, today: string): Promise<CreateResult> {
  try {
    return await asUser(userId, (c) => createIn(c, userId, input, today));
  } catch (e) {
    // Dos envíos simultáneos con la misma clave: el segundo choca con el índice único y devuelve el primero.
    if ((e as { code?: string }).code === "23505" && input.idempotencyKey) {
      const existing = await asUser(userId, (c) => loadMeals(c, "idempotency_key = $1", [input.idempotencyKey]));
      if (existing[0]) return { meal: existing[0], duplicate: true };
    }
    throw e;
  }
}

async function createIn(c: PoolClient, userId: string, input: MealInput, today: string): Promise<CreateResult> {
  if (input.idempotencyKey) {
    const found = await loadMeals(c, "idempotency_key = $1", [input.idempotencyKey]);
    if (found[0]) return { meal: found[0], duplicate: true };
  }
  let items = input.items;
  let title = input.title;
  let slot = input.slot;
  if (input.origin === "plan") {
    if (!input.plannedMealId) throw new MealError(422, "Falta la comida del plan.");
    const meal = await plannedMeal(c, userId, input.date, input.plannedMealId, today);
    // Minuta guardada: la misma comida (cualquier versión) no se registra dos veces.
    const ref = /^pl-([0-9a-f-]{36})-v\d+-(\d{4}-\d{2}-\d{2}-\d+)$/.exec(input.plannedMealId);
    if (ref) {
      const dup = await c.query<{ id: string }>("select id from app.meal_log where planned_meal_id like $1 and planned_meal_id like $2 limit 1", [`pl-${ref[1]}-v%`, `%-${ref[2]}`]);
      if (dup.rows[0]) throw new MealError(409, "Ya registraste esta comida de tu minuta. Si comiste más, edítala en el diario.");
    }
    // «Me la comí tal cual»: los ítems salen del plan del servidor. Si la persona ajustó cantidades, se usan las suyas.
    if (!items?.length) {
      items = [];
      for (const i of meal.items) items.push({ ref: `catalog:${i.foodId}`, quantity: i.grams, unit: (await catalogFoodData(i.foodId))?.basis ?? "g" });
    }
    title = title ?? meal.title;
    slot = slot ?? slotFromPlan(meal.slot);
  }
  const comp = await compute(c, items);
  const t = comp.totals;
  const r = await c.query<{ id: string }>(
    `insert into app.meal_log (user_id, consumed_on, consumed_time, time_zone, slot, origin, planned_meal_id, title,
       kcal, protein, carbs, fat, fiber, fiber_complete, idempotency_key)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) returning id`,
    [userId, input.date, input.time, appTimeZone(), slot, input.origin, input.plannedMealId, title, t.kcal, t.protein, t.carbs, t.fat, t.fiber, t.fiberComplete, input.idempotencyKey],
  );
  await writeItems(c, userId, r.rows[0].id, comp);
  return { meal: (await getMealIn(c, r.rows[0].id))!, duplicate: false };
}

/**
 * Edita una comida. `version` es la que la persona vio: si otro dispositivo la cambió después, no se pisa:
 * se responde 409 con la versión guardada para que decida.
 */
export async function updateMeal(userId: string, id: string, version: number, patch: Partial<MealInput>): Promise<MealView> {
  return asUser(userId, async (c) => {
    const current = await getMealIn(c, id);
    if (!current) throw new MealError(404, "La comida ya no existe (quizás la borraste en otro dispositivo).");
    if (current.version !== version)
      throw new MealError(409, "Esta comida cambió en otro dispositivo. Revisa la versión guardada antes de editar.", current);
    const sets: string[] = [];
    const args: unknown[] = [id, version];
    const add = (col: string, v: unknown) => {
      args.push(v);
      sets.push(`${col} = $${args.length}`);
    };
    if (patch.date !== undefined) add("consumed_on", patch.date);
    if (patch.time !== undefined) add("consumed_time", patch.time);
    if (patch.slot !== undefined) add("slot", patch.slot);
    if (patch.title !== undefined) add("title", patch.title);
    if (patch.items) {
      const comp = await compute(c, patch.items);
      const t = comp.totals;
      add("kcal", t.kcal);
      add("protein", t.protein);
      add("carbs", t.carbs);
      add("fat", t.fat);
      add("fiber", t.fiber);
      add("fiber_complete", t.fiberComplete);
      await writeItems(c, userId, id, comp);
    }
    const r = await c.query(
      `update app.meal_log set ${[...sets, "version = version + 1", "updated_at = now()"].join(", ")} where id = $1 and version = $2`,
      args,
    );
    if (r.rowCount !== 1) throw new MealError(409, "Esta comida cambió en otro dispositivo.", await getMealIn(c, id));
    return (await getMealIn(c, id))!;
  });
}

export async function deleteMeal(userId: string, id: string, version: number | null): Promise<void> {
  await asUser(userId, async (c) => {
    if (!UUID.test(id)) throw new MealError(404, "La comida ya no existe.");
    const r = await c.query("delete from app.meal_log where id = $1 and ($2::int is null or version = $2::int)", [id, version]);
    if (r.rowCount === 1) return;
    const current = await getMealIn(c, id);
    if (current) throw new MealError(409, "Esta comida cambió en otro dispositivo. Revisa la versión guardada antes de borrarla.", current);
    throw new MealError(404, "La comida ya no existe.");
  });
}

export type DaySummary = {
  date: string;
  today: string;
  dayType: DayType;
  /** Sin objetivo: perfil incompleto o plan bloqueado por salud. */
  planBlocked: boolean;
  balance: DayBalance;
  meals: MealView[];
  water: { totalMl: number; entries: WaterEntry[] };
};

/** Resumen del día: objetivo histórico, comidas, balance y agua (lo mismo para Hoy, el diario y el asistente). */
export async function daySummary(userId: string, date: string, today: string): Promise<DaySummary> {
  if (!isIsoDate(date)) throw new MealError(400, "Fecha no válida.");
  return asUser(userId, (c) => daySummaryIn(c, userId, date, today));
}

export async function daySummaryIn(c: PoolClient, userId: string, date: string, today: string): Promise<DaySummary> {
  const ctx = await loadPlanContext(c, today);
  const base = await baseForDay(c, userId, date, today, ctx.body);
  const { type, target } = dayTarget(base, ctx.trainings, date);
  const meals = await loadMeals(c, "consumed_on = $1", [date]);
  const entries = await listWater(c, date);
  return {
    date,
    today,
    dayType: type,
    planBlocked: !target,
    // Fibra: solo cuenta si cada comida la tiene completa (si no, se muestra «sin datos», nunca un total parcial).
    balance: dayBalance(target, meals.map((m) => ({ ...m.totals, fiber: m.fiberComplete ? m.totals.fiber : null }))),
    meals,
    water: { totalMl: entries.reduce((a, e) => a + e.ml, 0), entries },
  };
}

export type { Macros };

/** Respuesta de error de las rutas del diario. */
export function mealError(e: unknown): Response {
  if (e instanceof MealError) return privateJson({ error: e.message, ...(e.current !== undefined ? { current: e.current } : {}) }, { status: e.status });
  // Sin contenido de la comida en los logs: solo el código del error.
  console.error("meals:", (e as { code?: string }).code ?? "error");
  return privateJson({ error: "No pudimos guardar. Revisa tu conexión e inténtalo de nuevo." }, { status: 500 });
}


