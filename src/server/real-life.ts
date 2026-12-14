// Modo vida real (fase C3): despensa, sobras, precios propios, presupuesto, «cocina con lo que tienes», «voy a comer
// afuera» y meal prep. Todo por persona (RLS), validado aquí, con versión (concurrencia) e idempotencia en las altas.
// Nada de esto toca el diario alimentario ni usa IA: son cálculos deterministas sobre el catálogo y las recetas.
import type { PoolClient } from "pg";
import { addDays, isIsoDate, localDate } from "@/core/dates";
import { leftoverWindow, PANTRY_STATE_TEXT, pantryState, SAFETY_SOURCES, STORAGE_TEXT } from "@/core/food-safety";
import { cookWithWhatYouHave } from "@/core/kitchen";
import { planMealPrep, type PrepOptions } from "@/core/meal-prep";
import { ALLERGEN_NOTE, eatOutOptions, ESTIMATE_NOTE, PLACE_TIPS, PLACES, typicalFor, type Place } from "@/core/eat-out";
import type { Moment, PlanOptions } from "@/core/planner";
import { asUser } from "./db";
import { loadCatalog, searchCatalogFoods } from "./catalog";
import { budgetRow, leftoverRows, pantryRows, priceRows } from "./kitchen-data";
import { planningProfiles } from "./households";
import { context, loadBook, person, PlanError, planCatalog, plannedMealIn, shoppingPlan, viewIn } from "./plans";

const UUID = /^[0-9a-f-]{36}$/;
const KEY = /^[\w-]{8,80}$/;
const FOOD_ID = /^[a-z0-9_]{1,64}$/;
const UNITS = ["g", "ml", "unidad"] as const;
const LOCATIONS = ["refrigerador", "congelador", "despensa"] as const;
const PANTRY_STATUS = ["disponible", "usado", "descartado"] as const;
const LEFT_STATUS = ["disponible", "usada", "descartada"] as const;
const STORAGES = ["refrigerador", "congelador", "ambiente"] as const;
const MOMENTS: Moment[] = ["desayuno", "colacion", "almuerzo", "once", "cena"];

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined);
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : undefined);
/** Fecha opcional: undefined = no vino; null = borrar; string = válida. Lanza si viene mal. */
function dateField(v: unknown, label: string): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v === "string" && isIsoDate(v)) return v;
  throw new PlanError(422, `La fecha de ${label} no es válida.`);
}

async function catalogName(foodId: string): Promise<string | null> {
  const f = (await loadCatalog()).byId.get(foodId);
  return f && !f.hidden ? f.name : null;
}

// ---------- Despensa ----------

export async function getPantry(userId: string, today = localDate()) {
  return asUser(userId, async (c) => {
    const items = (await pantryRows(c, true)).map((p) => {
      const state = p.status === "disponible" ? pantryState(p.expiresOn, today) : null;
      return { ...p, state, stateText: state ? PANTRY_STATE_TEXT[state] : null };
    });
    const leftovers = (await leftoverRows(c, true)).map((l) => ({
      ...l,
      window: l.status === "disponible" ? leftoverWindow({ preparedOn: l.preparedOn, storage: l.storage, storedOn: l.storedOn, thawedOn: l.thawedOn }, today) : null,
    }));
    return { items, leftovers, storage: STORAGE_TEXT, sources: SAFETY_SOURCES };
  });
}

export async function addPantryItem(userId: string, v: unknown, today = localDate()) {
  const x = obj(v);
  const foodId = typeof x.foodId === "string" && FOOD_ID.test(x.foodId) ? x.foodId : null;
  const name = foodId ? await catalogName(foodId) : text(x.name, 80);
  if (foodId && !name) throw new PlanError(422, "Ese alimento no está en el catálogo.");
  if (!name) throw new PlanError(422, "Escribe qué tienes en casa.");
  const unit = oneOf(x.unit, UNITS) ?? "g";
  const quantity = x.quantity == null ? null : num(x.quantity, 0.1, 100000);
  if (quantity === undefined) throw new PlanError(422, "La cantidad debe ser mayor que cero.");
  const expires = dateField(x.expiresOn, "vencimiento") ?? null;
  const location = oneOf(x.location, LOCATIONS) ?? null;
  const source = oneOf(x.source, ["manual", "catalogo", "favorito", "compras"] as const) ?? (foodId ? "catalogo" : "manual");
  const key = typeof x.idempotencyKey === "string" && KEY.test(x.idempotencyKey) ? x.idempotencyKey : null;
  return asUser(userId, async (c) => {
    if (key) {
      const found = await c.query("select id from app.pantry_item where idempotency_key = $1", [key]);
      if (found.rows[0]) return { item: (await pantryRows(c, true)).find((p) => p.id === found.rows[0].id)!, duplicate: true };
    }
    const r = await c.query<{ id: string }>(
      `insert into app.pantry_item (user_id, food_id, name, quantity, unit, added_on, expires_on, location, source, idempotency_key)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
      [userId, foodId, name, quantity, unit, today, expires, location, source, key],
    );
    return { item: (await pantryRows(c, true)).find((p) => p.id === r.rows[0].id)!, duplicate: false };
  });
}

/** Editar cantidad, vencimiento, ubicación o estado (usado / descartado). Nunca descuenta solo: la persona confirma. */
export async function updatePantryItem(userId: string, id: string, v: unknown) {
  const x = obj(v);
  if (!UUID.test(id)) throw new PlanError(404, "No encontramos ese alimento.");
  if (typeof x.version !== "number") throw new PlanError(400, "Falta la versión.");
  const quantity = x.quantity === null ? null : x.quantity === undefined ? undefined : num(x.quantity, 0.1, 100000);
  if (x.quantity !== undefined && x.quantity !== null && quantity === undefined) throw new PlanError(422, "La cantidad debe ser mayor que cero.");
  const expires = dateField(x.expiresOn, "vencimiento");
  return asUser(userId, async (c) => {
    const cur = (await c.query("select * from app.pantry_item where id = $1 and household_id is null for update", [id])).rows[0];
    if (!cur) throw new PlanError(404, "No encontramos ese alimento.");
    if (cur.version !== x.version) throw new PlanError(409, "Este alimento cambió en otro dispositivo. Revisa y vuelve a intentar.");
    await c.query(
      `update app.pantry_item set name = $2, quantity = $3, unit = $4, expires_on = $5, location = $6, status = $7,
              version = version + 1, updated_at = now() where id = $1`,
      [
        id,
        cur.food_id ? cur.name : (text(x.name, 80) ?? cur.name),
        quantity === undefined ? cur.quantity : quantity,
        oneOf(x.unit, UNITS) ?? cur.unit,
        expires === undefined ? cur.expires_on : expires,
        x.location === null ? null : (oneOf(x.location, LOCATIONS) ?? cur.location),
        oneOf(x.status, PANTRY_STATUS) ?? cur.status,
      ],
    );
    return (await pantryRows(c, true)).find((p) => p.id === id)!;
  });
}

export async function deletePantryItem(userId: string, id: string) {
  if (!UUID.test(id)) return false;
  return asUser(userId, async (c) => (await c.query("delete from app.pantry_item where id = $1 and household_id is null", [id])).rowCount === 1);
}

// ---------- Sobras ----------

export async function addLeftover(userId: string, v: unknown, today = localDate()) {
  const x = obj(v);
  const recipeId = typeof x.recipeId === "string" && FOOD_ID.test(x.recipeId) ? x.recipeId : null;
  const recipe = recipeId ? loadBook().recetas.find((r) => r.id === recipeId) : null;
  if (recipeId && !recipe) throw new PlanError(422, "No encontramos esa receta.");
  const name = text(x.name, 80) ?? recipe?.nombre ?? null;
  if (!name) throw new PlanError(422, "Escribe qué te sobró.");
  const storage = oneOf(x.storage, STORAGES);
  if (!storage) throw new PlanError(422, "Indica dónde lo guardaste (refrigerador, congelador o fuera del frío).");
  const prepared = dateField(x.preparedOn, "preparación") ?? null;
  const stored = dateField(x.storedOn, "guardado") ?? null;
  if (prepared && prepared > today) throw new PlanError(422, "La fecha de preparación no puede ser futura.");
  const portions = x.portions == null ? null : num(x.portions, 0.5, 50);
  const grams = x.grams == null ? null : num(x.grams, 1, 20000);
  if (portions === undefined || grams === undefined) throw new PlanError(422, "Revisa la cantidad.");
  const key = typeof x.idempotencyKey === "string" && KEY.test(x.idempotencyKey) ? x.idempotencyKey : null;
  return asUser(userId, async (c) => {
    if (key) {
      const found = await c.query("select id from app.leftover where idempotency_key = $1", [key]);
      if (found.rows[0]) {
        const l = (await leftoverRows(c, true)).find((y) => y.id === found.rows[0].id)!;
        return { leftover: { ...l, window: leftoverWindow(l, today) }, duplicate: true };
      }
    }
    const r = await c.query<{ id: string }>(
      `insert into app.leftover (user_id, name, recipe_id, portions, grams, prepared_on, storage, stored_on, exclude_from_plan, idempotency_key)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id`,
      [userId, name, recipeId, portions, grams, prepared, storage, stored ?? (storage === "congelador" ? prepared : null), x.excludeFromPlan === true, key],
    );
    const l = (await leftoverRows(c, true)).find((y) => y.id === r.rows[0].id)!;
    return { leftover: { ...l, window: leftoverWindow(l, today) }, duplicate: false };
  });
}

export async function updateLeftover(userId: string, id: string, v: unknown, today = localDate()) {
  const x = obj(v);
  if (!UUID.test(id)) throw new PlanError(404, "No encontramos esa sobra.");
  if (typeof x.version !== "number") throw new PlanError(400, "Falta la versión.");
  const thawed = dateField(x.thawedOn, "descongelado");
  if (thawed && thawed > today) throw new PlanError(422, "La fecha de descongelado no puede ser futura.");
  return asUser(userId, async (c) => {
    const cur = (await c.query("select * from app.leftover where id = $1 for update", [id])).rows[0];
    if (!cur) throw new PlanError(404, "No encontramos esa sobra.");
    if (cur.version !== x.version) throw new PlanError(409, "Esta sobra cambió en otro dispositivo. Revisa y vuelve a intentar.");
    const storage = oneOf(x.storage, STORAGES) ?? cur.storage;
    await c.query(
      `update app.leftover set status = $2, exclude_from_plan = $3, storage = $4, thawed_on = $5, portions = $6,
              stored_on = $7, version = version + 1, updated_at = now() where id = $1`,
      [
        id,
        oneOf(x.status, LEFT_STATUS) ?? cur.status,
        typeof x.excludeFromPlan === "boolean" ? x.excludeFromPlan : cur.exclude_from_plan,
        storage,
        thawed === undefined ? cur.thawed_on : thawed,
        x.portions === undefined ? cur.portions : (num(x.portions, 0.5, 50) ?? cur.portions),
        storage === "congelador" && cur.storage !== "congelador" ? today : cur.stored_on,
      ],
    );
    const l = (await leftoverRows(c, true)).find((y) => y.id === id)!;
    return { ...l, window: leftoverWindow(l, today) };
  });
}

export async function deleteLeftover(userId: string, id: string) {
  if (!UUID.test(id)) return false;
  return asUser(userId, async (c) => (await c.query("delete from app.leftover where id = $1", [id])).rowCount === 1);
}

// ---------- Precios y presupuesto ----------

export async function getPrices(userId: string) {
  return asUser(userId, async (c) => ({ prices: await priceRows(c), budget: await budgetRow(c) }));
}

/** Solo precios que la persona ingresa (o de una fuente verificable que ella misma cita). Nunca inventados. */
export async function addPrice(userId: string, v: unknown, today = localDate()) {
  const x = obj(v);
  const foodId = typeof x.foodId === "string" && FOOD_ID.test(x.foodId) ? x.foodId : null;
  const name = foodId ? await catalogName(foodId) : text(x.name, 80);
  if (!name) throw new PlanError(422, "Indica el alimento.");
  const price = typeof x.priceClp === "number" && Number.isInteger(x.priceClp) && x.priceClp > 0 && x.priceClp <= 10_000_000 ? x.priceClp : null;
  if (!price) throw new PlanError(422, "Escribe el precio en pesos (sin decimales).");
  const grams = x.grams == null ? null : num(x.grams, 1, 100000);
  if (grams === undefined) throw new PlanError(422, "Revisa el peso o volumen del envase.");
  const observed = dateField(x.observedOn, "precio") ?? today;
  if (observed > today) throw new PlanError(422, "La fecha del precio no puede ser futura.");
  const source = x.source === "fuente" ? "fuente" : "usuario";
  const ref = text(x.sourceRef, 200);
  if (source === "fuente" && !ref) throw new PlanError(422, "Indica de dónde sale el precio.");
  return asUser(userId, async (c) => {
    const r = await c.query<{ id: string }>(
      `insert into app.food_price (user_id, food_id, name, price_clp, unit_label, grams, observed_on, store, region, source, source_ref)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
      [userId, foodId, name, price, text(x.unitLabel, 40), grams, observed, text(x.store, 60), text(x.region, 60), source, ref],
    );
    return (await priceRows(c)).find((p) => p.id === r.rows[0].id)!;
  });
}

export async function deletePrice(userId: string, id: string) {
  if (!UUID.test(id)) return false;
  return asUser(userId, async (c) => (await c.query("delete from app.food_price where id = $1 and household_id is null", [id])).rowCount === 1);
}

export async function putBudget(userId: string, v: unknown) {
  const x = obj(v);
  return asUser(userId, async (c) => {
    const cur = await budgetRow(c);
    if (x.amountClp === null) {
      await c.query("delete from app.food_budget");
      return null;
    }
    const period = oneOf(x.period, ["diario", "semanal", "mensual"] as const);
    const amount = typeof x.amountClp === "number" && Number.isInteger(x.amountClp) && x.amountClp > 0 && x.amountClp <= 100_000_000 ? x.amountClp : null;
    if (!period || !amount) throw new PlanError(422, "Indica el monto en pesos y si es diario, semanal o mensual.");
    if (cur && x.version !== cur.version) throw new PlanError(409, "Tu presupuesto cambió en otro dispositivo. Revisa y vuelve a intentar.");
    await c.query(
      `insert into app.food_budget (user_id, period, amount_clp) values ($1, $2, $3)
       on conflict (user_id) do update set period = excluded.period, amount_clp = excluded.amount_clp, version = app.food_budget.version + 1, updated_at = now()`,
      [userId, period, amount],
    );
    return budgetRow(c);
  });
}

// ---------- Cocina con lo que tienes ----------

const BASE_OPTIONS: PlanOptions = { variety: "media", cookMinutes: null, include: [], seed: "vida-real" };

async function mealTarget(c: PoolClient, ref: unknown) {
  if (typeof ref !== "string") return null;
  const found = await plannedMealIn(c, ref);
  return found ? { ref, date: found.date, meal: found.meal, current: found.current, version: found.version, planId: found.planId } : null;
}

export async function kitchenOptions(userId: string, v: unknown, today = localDate()) {
  const x = obj(v);
  const moment = oneOf(x.moment, MOMENTS);
  const maxActive = x.maxActive == null ? null : num(x.maxActive, 0, 240);
  return asUser(userId, async (c) => {
    const p = await person(c, today);
    const { foods } = await planCatalog();
    const ctx = context(p, loadBook(), foods, BASE_OPTIONS);
    // Fase C4: «¿Qué podemos cocinar con lo que tenemos?» usa la despensa del grupo y respeta lo bloqueado para
    // cada persona que autorizó su perfil (sin decir de quién es cada restricción).
    const hid = x.grupo === true ? ((await c.query<{ id: string | null }>("select app.my_household() as id")).rows[0]?.id ?? null) : null;
    if (x.grupo === true && !hid) throw new PlanError(404, "No perteneces a un grupo.");
    if (hid) {
      const blocked = { ...ctx.rules.blocked };
      for (const m of await planningProfiles(c, hid)) for (const id of m.profile?.blocked ?? []) blocked[id] ??= "no compatible con una persona del grupo";
      ctx.rules = { ...ctx.rules, blocked };
    }
    const target = hid ? null : await mealTarget(c, x.ref);
    const pantry = (await pantryRows(c, false, hid)).map((r) => ({ foodId: r.foodId, name: r.name, grams: r.unit === "unidad" ? null : r.quantity, expiresOn: r.expiresOn }));
    const options = cookWithWhatYouHave(pantry, ctx, today, { moment: moment ?? (target?.meal.slot as Moment | undefined), maxActive: maxActive ?? null, targetKcal: target?.meal.totals.kcal ?? null, limit: 8 });
    return {
      pantryCount: pantry.length,
      expired: pantry.filter((r) => pantryState(r.expiresOn, today) === "vencido").map((r) => r.name),
      target: target ? { ref: target.ref, date: target.date, title: target.meal.title, kcal: target.meal.totals.kcal } : null,
      options,
      group: !!hid,
      note: "Que un alimento esté en tu despensa no significa que esté en buen estado: revisa fecha, olor y aspecto antes de usarlo.",
    };
  });
}

// ---------- Voy a comer afuera ----------

/** Convierte el menú que escribe la persona en platos tipo del catálogo (búsqueda local, sin IA). */
async function menuDishes(menu: string) {
  const parts = menu
    .split(/[\n,;]|\s+o\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3)
    .slice(0, 8);
  const out: { title: string; items: [string, number][]; matched: string | null }[] = [];
  for (const p of parts) {
    const hit = (await searchCatalogFoods(p, { limit: 1 }))[0] ?? null;
    if (!hit) {
      out.push({ title: p, items: [], matched: null });
      continue;
    }
    const portion = hit.portions.find((x) => x.g >= 80) ?? hit.portions[0];
    out.push({ title: p, items: [[hit.id, Math.min(450, Math.max(80, portion?.g ?? 200))]], matched: hit.name });
  }
  return out;
}

export async function eatOut(userId: string, v: unknown, today = localDate()) {
  const x = obj(v);
  const place = oneOf(x.place, Object.keys(PLACES) as Place[]);
  if (!place) throw new PlanError(422, "Elige dónde vas a comer.");
  const menu = text(x.menu, 600);
  return asUser(userId, async (c) => {
    const p = await person(c, today);
    const { foods } = await planCatalog();
    const target = await mealTarget(c, x.ref);
    const fromMenu = menu ? await menuDishes(menu) : [];
    const dishes = [...fromMenu.filter((d) => d.items.length), ...(fromMenu.length ? [] : typicalFor(place))];
    const options = eatOutOptions(dishes, foods, p.rules, target ? { kcal: target.meal.totals.kcal, protein: target.meal.totals.protein } : null);
    return {
      place,
      label: PLACES[place],
      tip: PLACE_TIPS[place],
      target: target ? { ref: target.ref, date: target.date, title: target.meal.title, kcal: target.meal.totals.kcal } : null,
      options,
      unmatched: fromMenu.filter((d) => !d.items.length).map((d) => d.title),
      matched: fromMenu.filter((d) => d.matched).map((d) => ({ text: d.title, food: d.matched })),
      notes: [ESTIMATE_NOTE, ALLERGEN_NOTE, "Después puedes registrar lo que realmente comiste. No hace falta saltarse comidas ni compensar."],
    };
  });
}

// ---------- Meal prep ----------

export function parsePrepOptions(v: unknown, start: string, end: string): PrepOptions | { problem: string } {
  const x = obj(v);
  const cookDays = Array.isArray(x.cookDays) ? [...new Set(x.cookDays.filter((d): d is string => typeof d === "string" && isIsoDate(d) && d >= start && d <= end))].sort().slice(0, 7) : [];
  if (!cookDays.length) return { problem: "Elige al menos un día para cocinar dentro de la minuta." };
  const minutes = num(x.minutes, 20, 480);
  if (minutes === undefined) return { problem: "Indica cuánto tiempo tienes (20 a 480 minutos)." };
  const maxPreps = num(x.maxPreps, 1, 10) ?? 4;
  const equipment = Array.isArray(x.equipment) ? x.equipment.filter((e): e is string => typeof e === "string" && /^[a-z_]{2,30}$/.test(e)).slice(0, 12) : undefined;
  return { cookDays, minutes: Math.round(minutes), maxPreps: Math.round(maxPreps), freeze: x.freeze !== false, daily: x.daily === true, equipment };
}

export async function mealPrep(userId: string, v: unknown, opts: { save?: boolean } = {}, today = localDate()) {
  const x = obj(v);
  const key = typeof x.idempotencyKey === "string" && KEY.test(x.idempotencyKey) ? x.idempotencyKey : null;
  return asUser(userId, async (c) => {
    const plan = await shoppingPlan(c, typeof x.plan === "string" && UUID.test(x.plan) ? x.plan : null, today);
    if (!plan) throw new PlanError(404, "Primero crea una minuta para organizar tu cocina.", { reason: "sin_minuta" });
    const view = (await viewIn(c, plan.id))!;
    const parsed = parsePrepOptions(x, view.start, view.end);
    if ("problem" in parsed) throw new PlanError(422, parsed.problem);
    const p = await person(c, today);
    if (!parsed.equipment) parsed.equipment = p.lifestyle.equipment ?? [];
    if (opts.save && key) {
      const found = await c.query("select id, result from app.meal_prep where idempotency_key = $1", [key]);
      if (found.rows[0]) return { id: found.rows[0].id, planId: plan.id, version: view.shownVersion, start: view.start, end: view.end, inputs: parsed, result: found.rows[0].result, duplicate: true };
    }
    const { foods } = await planCatalog();
    const days = view.days.filter((d) => d.date >= today);
    const result = planMealPrep(days.length ? days : view.days, loadBook(), foods, parsed);
    let id: string | null = null;
    if (opts.save) {
      const r = await c.query<{ id: string }>(
        "insert into app.meal_prep (user_id, plan_id, plan_version, inputs, result, idempotency_key) values ($1, $2, $3, $4, $5, $6) returning id",
        [userId, plan.id, view.shownVersion, JSON.stringify(parsed), JSON.stringify(result), key],
      );
      id = r.rows[0].id;
    }
    return { id, planId: plan.id, version: view.shownVersion, start: view.start, end: view.end, inputs: parsed, result, duplicate: false };
  });
}

export async function lastMealPrep(userId: string) {
  return asUser(userId, async (c) => {
    const r = await c.query("select id, plan_id, plan_version, inputs, result, created_at from app.meal_prep order by created_at desc limit 1");
    const x = r.rows[0];
    return x ? { id: x.id, planId: x.plan_id, version: x.plan_version, inputs: x.inputs, result: x.result, createdAt: new Date(x.created_at).toISOString() } : null;
  });
}

export const cookDaysDefault = (start: string, end: string, today: string) => {
  const from = start > today ? start : today;
  return from <= end ? [from, addDays(from, 3) <= end ? addDays(from, 3) : null].filter((d): d is string => !!d) : [];
};
