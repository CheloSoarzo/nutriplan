// Minutas persistentes (fase C2). El servidor genera, valida y guarda; el teléfono solo pide. Cada cambio crea una
// versión nueva (foto completa), con control de concurrencia (baseVersion) e idempotencia (opKey). Nada de IA aquí.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { PoolClient } from "pg";
import { computeTargets, profileProblem, safetyFor } from "@/core/targets";
import { sanitizeLifestyle, type Lifestyle } from "@/core/lifestyle";
import { isRecommendable, type FoodRules } from "@/core/restrictions";
import { addDays, isIsoDate, localDate } from "@/core/dates";
import {
  candidatesFor,
  recipeProblem as recipeProblemFor,
  DEFAULT_TIMES,
  foodAlternatives,
  generatePlan,
  itemOf,
  mealAlternatives,
  mealFromRecipe,
  refreshDay,
  scaleMeal,
  totalsOf,
  type Catalog,
  type Context,
  type Moment,
  type PlanDayOut,
  type PlanFood,
  type PlanMeal,
  type PlanOptions,
  type RecipeBook,
  type SlotConfig,
} from "@/core/planner";
import { consolidate, qtyText as fmtQty, unitsText, type ShopNeed } from "@/core/plan-shopping";
import type { Training } from "@/core/day-type";
import { asUser } from "./db";
import { loadCatalog, type CatalogFood } from "./catalog";
import { loadPlanContext } from "./meals";
import type { PdfContext } from "./plan-pdf";
import { budgetRow, loggedPlanMeals, pantryFoodIds, pantryRows, usableLeftovers, userPrices } from "./kitchen-data";
import { pantryState } from "@/core/food-safety";
import { checkBudget, estimateCost } from "@/core/budget";
import { ESTIMATE_NOTE, PLACES, type Place } from "@/core/eat-out";
import { dayTypeFor, SPORTS } from "@/core/day-type";

// ---------- Datos ----------

let bookCache: RecipeBook | null = null;
export function loadBook(): RecipeBook {
  bookCache ??= JSON.parse(readFileSync(path.join(process.cwd(), "db/catalog/recetas-minuta.json"), "utf8")) as RecipeBook;
  return bookCache;
}

export const toPlanFood = (f: CatalogFood): PlanFood => ({
  id: f.id,
  name: f.name,
  category: f.category,
  state: f.state,
  basis: f.basis,
  per100: { kcal: f.per100.kcal, protein: f.per100.protein, carbs: f.per100.carbs, fat: f.per100.fat, fiber: f.per100.fiber },
  portions: f.portions.map((p) => ({ name: p.name, g: p.g })),
  ingredients: f.ingredients?.map((i) => ({ id: i.id, g: i.g })) ?? null,
  yieldG: f.yieldG ?? null,
  gPerMl: f.basis === "ml" ? (f.density?.gPerMl ?? null) : null,
  usable: !f.hidden && f.planningOk && f.per100.protein != null && f.per100.carbs != null && f.per100.fat != null,
});

export async function planCatalog(): Promise<{ foods: Catalog; version: string }> {
  const cat = await loadCatalog();
  const memo = new Map<string, PlanFood>();
  return {
    version: cat.version,
    foods: {
      get(id) {
        if (!memo.has(id)) {
          const f = cat.byId.get(id);
          if (!f) return undefined;
          memo.set(id, toPlanFood(f));
        }
        return memo.get(id);
      },
    },
  };
}

export class PlanError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

// ---------- Entrada ----------

export const PERIOD_DAYS = { dia: 1, semana: 7, quincena: 15, mes: 28 } as const;
export type Period = keyof typeof PERIOD_DAYS;
const MOMENTS: Moment[] = ["desayuno", "colacion", "almuerzo", "once", "cena"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const KEY = /^[\w-]{8,80}$/;
const FOOD_ID = /^[a-z0-9_]{1,64}$/;

export type GenerateRequest = {
  period: Period;
  start: string;
  slots: SlotConfig[];
  variety: PlanOptions["variety"];
  cookMinutes: number | null;
  include: string[];
  idempotencyKey: string | null;
  /** C3: reparto de energía, aprovechar compras, usar la despensa, presupuesto de esta minuta y sobras. */
  share: "almuerzo" | "parejo";
  reuse: boolean;
  usePantry: boolean;
  budget: "bajo" | "medio" | "alto" | null;
  useLeftovers: boolean;
};

const COOK: Record<string, number | null> = { nada: 0, "15": 15, "30": 30, "60": 60, mas: null };

/** Valida lo que manda el teléfono. Lo no enviado se completa con el estilo de vida (nunca se inventa). */
export function parseGenerate(v: unknown, lifestyle: Lifestyle, today: string): GenerateRequest | { problem: string } {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const period = (typeof x.period === "string" && x.period in PERIOD_DAYS ? x.period : "semana") as Period;
  const start = isIsoDate(x.start) ? (x.start as string) : today;
  if (start < addDays(today, -1) || start > addDays(today, 60)) return { problem: "La minuta debe empezar entre ayer y los próximos 60 días." };
  let slots: SlotConfig[] = [];
  if (Array.isArray(x.slots)) {
    for (const s of x.slots.slice(0, 6)) {
      const o = (s ?? {}) as Record<string, unknown>;
      if (!MOMENTS.includes(o.slot as Moment)) return { problem: "Momento de comida no válido." };
      const time = typeof o.time === "string" && TIME.test(o.time) ? o.time : lifestyle.times?.[o.slot as Moment] ?? DEFAULT_TIMES[o.slot as Moment];
      slots.push({ slot: o.slot as Moment, time });
    }
  }
  if (!slots.length) {
    const n = lifestyle.meals ?? "4";
    const base: Moment[] =
      n === "2" || n === "3" ? ["desayuno", "almuerzo", "cena"] : n === "4" ? ["desayuno", "almuerzo", "once", "cena"] : ["desayuno", "colacion", "almuerzo", "once", "cena"];
    slots = base.filter((m) => !lifestyle.skips?.includes(m) || m === "almuerzo").map((m) => ({ slot: m, time: lifestyle.times?.[m] ?? DEFAULT_TIMES[m] }));
  }
  if (slots.length < 2) return { problem: "Elige al menos dos comidas al día. No proponemos ayunos prolongados." };
  if (new Set(slots.map((s) => s.slot)).size !== slots.length) {
    // Dos colaciones son válidas; los demás momentos, una vez.
    const counts = slots.reduce<Record<string, number>>((a, s) => ({ ...a, [s.slot]: (a[s.slot] ?? 0) + 1 }), {});
    if (Object.entries(counts).some(([k, n]) => n > (k === "colacion" ? 2 : 1))) return { problem: "Hay un momento de comida repetido." };
  }
  const variety = x.variety === "poca" || x.variety === "mucha" || x.variety === "media" ? x.variety : lifestyle.variety ?? "media";
  const cookMinutes =
    typeof x.cookMinutes === "number" && [0, 15, 30, 60].includes(x.cookMinutes) ? x.cookMinutes : x.cookMinutes === null ? null : lifestyle.cookTime ? COOK[lifestyle.cookTime] : null;
  const include = Array.isArray(x.include) ? x.include.filter((i): i is string => typeof i === "string" && FOOD_ID.test(i)).slice(0, 20) : [];
  const idempotencyKey = typeof x.idempotencyKey === "string" && KEY.test(x.idempotencyKey) ? x.idempotencyKey : null;
  const share = x.share === "parejo" ? "parejo" : "almuerzo";
  const budget = x.budget === "bajo" || x.budget === "medio" || x.budget === "alto" ? x.budget : null;
  return {
    period,
    start,
    slots: slots.sort((a, b) => a.time.localeCompare(b.time)),
    variety,
    cookMinutes,
    include,
    idempotencyKey,
    share,
    reuse: x.reuse === true,
    usePantry: x.usePantry === true,
    budget,
    useLeftovers: x.useLeftovers === true,
  };
}

// ---------- Vista ----------

export const mealRef = (planId: string, version: number, date: string, idx: number) => `pl-${planId}-v${version}-${date}-${idx}`;
const REF = /^pl-([0-9a-f-]{36})-v(\d{1,4})-(\d{4}-\d{2}-\d{2})-(\d{1,2})$/;
export function parseMealRef(ref: string) {
  const m = REF.exec(ref);
  return m ? { planId: m[1], version: Number(m[2]), date: m[3], idx: Number(m[4]) } : null;
}

export type PlanSummary = { id: string; period: Period; start: string; end: string; version: number; status: string; createdAt: string; updatedAt: string };
export type VersionInfo = { version: number; reason: string; createdAt: string };
export type PlanView = PlanSummary & {
  shownVersion: number;
  days: (PlanDayOut & { refs: string[] })[];
  totals: { kcal: number; protein: number; carbs: number; fat: number; fiber: number | null; days: number; okDays: number };
  inputs: Record<string, unknown>;
  catalogVersion: string;
  recipesVersion: string;
  versions: VersionInfo[];
};

type PlanRow = { id: string; period: Period; start_date: string; end_date: string; current_version: number; status: string; created_at: Date; updated_at: Date };
type VersionRow = { version: number; reason: string; inputs: Record<string, unknown>; days: PlanDayOut[]; totals: PlanView["totals"]; catalog_version: string; recipes_version: string; created_at: Date; op_key: string | null };

const iso = (d: Date | string) => (typeof d === "string" ? d : d.toISOString());
const dateOnly = (d: Date | string) => (typeof d === "string" ? d.slice(0, 10) : localDate(d, "UTC"));

function summary(r: PlanRow): PlanSummary {
  return { id: r.id, period: r.period, start: dateOnly(r.start_date), end: dateOnly(r.end_date), version: r.current_version, status: r.status, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at) };
}

const PLAN_COLS = "id, period, to_char(start_date, 'YYYY-MM-DD') as start_date, to_char(end_date, 'YYYY-MM-DD') as end_date, current_version, status, created_at, updated_at";

async function planRow(c: PoolClient, id: string, lock = false): Promise<PlanRow | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const r = await c.query<PlanRow>(`select ${PLAN_COLS} from app.meal_plan where id = $1${lock ? " for update" : ""}`, [id]);
  return r.rows[0] ?? null;
}

async function versionRow(c: PoolClient, id: string, version: number): Promise<VersionRow | null> {
  const r = await c.query<VersionRow>("select * from app.meal_plan_version where plan_id = $1 and version = $2", [id, version]);
  return r.rows[0] ?? null;
}

export async function viewIn(c: PoolClient, id: string, version?: number): Promise<PlanView | null> {
  const p = await planRow(c, id);
  if (!p) return null;
  const v = await versionRow(c, id, version ?? p.current_version);
  if (!v) return null;
  const versions = (await c.query<{ version: number; reason: string; created_at: Date }>("select version, reason, created_at from app.meal_plan_version where plan_id = $1 order by version desc limit 50", [id])).rows;
  return {
    ...summary(p),
    shownVersion: v.version,
    days: v.days.map((d) => ({ ...d, refs: d.meals.map((m) => mealRef(id, v.version, d.date, m.idx)) })),
    totals: v.totals,
    inputs: v.inputs,
    catalogVersion: v.catalog_version,
    recipesVersion: v.recipes_version,
    versions: versions.map((x) => ({ version: x.version, reason: x.reason, createdAt: iso(x.created_at) })),
  };
}

function planTotals(days: PlanDayOut[]): PlanView["totals"] {
  const t = totalsOf(days.map((d) => d.totals));
  const n = days.length || 1;
  return {
    kcal: Math.round(t.kcal / n),
    protein: Math.round(t.protein / n),
    carbs: Math.round(t.carbs / n),
    fat: Math.round(t.fat / n),
    fiber: t.fiber == null ? null : Math.round(t.fiber / n),
    days: days.length,
    okDays: days.filter((d) => d.status === "ok").length,
  };
}

// ---------- Contexto de la persona ----------

export type Person = { rules: FoodRules; lifestyle: Lifestyle; targets: ReturnType<typeof computeTargets>; trainings: Training[]; prefsSummary: string[] };

export async function person(c: PoolClient, today: string): Promise<Person> {
  const ctx = await loadPlanContext(c, today);
  if (!ctx.body) throw new PlanError(422, "Completa tu perfil (edad, estatura, peso y objetivo) para calcular tu minuta.", { reason: "perfil" });
  const problem = profileProblem(ctx.body, today);
  if (problem) throw new PlanError(422, problem, { reason: "perfil" });
  if (safetyFor(ctx.body).planBlocked)
    throw new PlanError(422, "Con lo que nos contaste de tu salud no generamos minutas automáticas: conversa tu alimentación con un profesional.", { reason: "salud" });
  return {
    rules: ctx.rules,
    lifestyle: sanitizeLifestyle(ctx.state.lifestyle),
    targets: computeTargets(ctx.body, today),
    trainings: ctx.trainings,
    prefsSummary: ctx.rules.summary,
  };
}

export function context(p: Person, book: RecipeBook, foods: Catalog, options: PlanOptions): Context {
  return { book, foods, rules: p.rules, lifestyle: p.lifestyle, options };
}

// ---------- Generar ----------

async function recentRecipes(c: PoolClient, before: string): Promise<string[][]> {
  // Recetas de los 7 días previos (de la minuta vigente en cada día) para no repetir al encadenar semanas.
  const days = await daysIn(c, addDays(before, -7), addDays(before, -1));
  return days.map((d) => d.meals.map((m) => m.recipeId).filter((x): x is string => !!x));
}

export async function generate(userId: string, input: unknown, today = localDate()): Promise<{ plan: PlanView; duplicate: boolean }> {
  const t0 = Date.now();
  try {
    return await asUser(userId, async (c) => {
      const p = await person(c, today);
      const req = parseGenerate(input, p.lifestyle, today);
      if ("problem" in req) throw new PlanError(422, req.problem);
      if (req.idempotencyKey) {
        const found = await c.query<{ id: string }>("select id from app.meal_plan where idempotency_key = $1", [req.idempotencyKey]);
        if (found.rows[0]) return { plan: (await viewIn(c, found.rows[0].id))!, duplicate: true };
      }
      const book = loadBook();
      const { foods, version: catalogVersion } = await planCatalog();
      const n = PERIOD_DAYS[req.period];
      const dates = Array.from({ length: n }, (_, i) => addDays(req.start, i));
      const options: PlanOptions = {
        variety: req.variety,
        cookMinutes: req.cookMinutes,
        include: req.include,
        seed: `${userId.slice(0, 8)}|${req.start}|${Date.now()}`,
        share: req.share,
        reuse: req.reuse,
        ...(req.budget ? { budget: req.budget } : {}),
        ...(req.usePantry || req.reuse ? { pantry: await pantryFoodIds(c, today) } : {}),
        ...((req.budget ?? p.lifestyle.budget) === "bajo" ? { prices: await userPrices(c) } : {}),
      };
      const locked = req.useLeftovers ? await leftoverLocks(c, today, dates, req.slots, book, foods) : {};
      const result = generatePlan(
        { dates, slots: req.slots, targets: p.targets, trainings: p.trainings, rules: p.rules, lifestyle: p.lifestyle, options, locked, history: await recentRecipes(c, req.start) },
        book,
        foods,
      );
      if (!result.ok) throw new PlanError(422, "No pudimos armar una minuta compatible con tus restricciones.", { problems: result.problems });
      const inputs = {
        slots: req.slots,
        options,
        targets: p.targets,
        restricciones: p.prefsSummary,
        estiloDeVida: pickLifestyle(p.lifestyle),
        entrenamientos: p.trainings.filter((t) => dates.includes(t.date)).map((t) => ({ date: t.date, sport: t.sport, time: t.time, durationMin: t.durationMin })),
        generadoEn: new Date().toISOString(),
        msGeneracion: Date.now() - t0,
      };
      const plan = await c.query<{ id: string }>(
        "insert into app.meal_plan (user_id, period, start_date, end_date, idempotency_key) values ($1, $2, $3, $4, $5) returning id",
        [userId, req.period, req.start, dates[dates.length - 1], req.idempotencyKey],
      );
      const id = plan.rows[0].id;
      await insertVersion(c, userId, id, 1, "Minuta generada", null, inputs, result.days, catalogVersion, book.version);
      await syncShopping(c, userId, id, 1, result.days, book, foods);
      return { plan: (await viewIn(c, id))!, duplicate: false };
    });
  } catch (e) {
    if ((e as { code?: string }).code === "23505" && typeof (input as { idempotencyKey?: unknown })?.idempotencyKey === "string") {
      const key = (input as { idempotencyKey: string }).idempotencyKey;
      const again = await asUser(userId, async (c) => {
        const f = await c.query<{ id: string }>("select id from app.meal_plan where idempotency_key = $1", [key]);
        return f.rows[0] ? viewIn(c, f.rows[0].id) : null;
      });
      if (again) return { plan: again, duplicate: true };
    }
    throw e;
  }
}

/**
 * Sobras dentro de la referencia de conservación → comidas bloqueadas en el primer momento compatible antes de su
 * fecha límite. Solo si la persona lo pide al generar; las sobras excluidas no se usan nunca.
 */
async function leftoverLocks(c: PoolClient, today: string, dates: string[], slots: SlotConfig[], book: RecipeBook, foods: Catalog) {
  const locks: Record<string, PlanMeal> = {};
  for (const l of await usableLeftovers(c, today)) {
    const r = book.recetas.find((x) => x.id === l.recipeId);
    if (!r || !l.window.usable) continue;
    let left = Math.max(1, Math.floor(l.portions ?? 1));
    for (const d of dates) {
      if (d > l.window.until || left <= 0) break;
      const idx = slots.findIndex((s, i) => r.momentos.includes(s.slot) && !locks[`${d}|${i}`]);
      if (idx < 0) continue;
      const m = mealFromRecipe(r, slots[idx].slot, slots[idx].time, idx, foods);
      locks[`${d}|${idx}`] = { ...m, title: `${r.nombre} (sobras)`, leftoverId: l.id, locked: true, note: `Sobra guardada. ${l.window.text} Recaliéntala hasta 74 °C.` };
      left--;
    }
  }
  return locks;
}

function pickLifestyle(l: Lifestyle) {
  return { cookTime: l.cookTime, cookSkill: l.cookSkill, budget: l.budget, variety: l.variety, shifts: l.shifts, equipment: l.equipment, cookMode: l.cookMode };
}

async function insertVersion(
  c: PoolClient,
  userId: string,
  planId: string,
  version: number,
  reason: string,
  opKey: string | null,
  inputs: Record<string, unknown>,
  days: PlanDayOut[],
  catalogVersion: string,
  recipesVersion: string,
) {
  await c.query(
    `insert into app.meal_plan_version (plan_id, user_id, version, reason, op_key, inputs, days, totals, catalog_version, recipes_version)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [planId, userId, version, reason.slice(0, 120), opKey, JSON.stringify(inputs), JSON.stringify(days), JSON.stringify(planTotals(days)), catalogVersion, recipesVersion],
  );
}

// ---------- Leer ----------

export async function listPlans(userId: string): Promise<PlanSummary[]> {
  return asUser(userId, async (c) => (await c.query<PlanRow>(`select ${PLAN_COLS} from app.meal_plan order by created_at desc limit 50`)).rows.map(summary));
}

export async function getPlan(userId: string, id: string, version?: number): Promise<PlanView | null> {
  return asUser(userId, (c) => viewIn(c, id, version));
}

/** Días persistidos entre dos fechas: para cada fecha, la minuta activa más reciente que la cubre. */
export async function daysIn(c: PoolClient, from: string, to: string): Promise<(PlanDayOut & { planId: string; version: number; refs: string[] })[]> {
  const r = await c.query<{ id: string; current_version: number; days: PlanDayOut[] }>(
    `select p.id, p.current_version, v.days from app.meal_plan p
       join app.meal_plan_version v on v.plan_id = p.id and v.version = p.current_version
      where p.status = 'activa' and p.start_date <= $2 and p.end_date >= $1
      order by p.created_at desc`,
    [from, to],
  );
  const out = new Map<string, PlanDayOut & { planId: string; version: number; refs: string[] }>();
  for (const row of r.rows)
    for (const d of row.days)
      if (d.date >= from && d.date <= to && !out.has(d.date))
        out.set(d.date, { ...d, planId: row.id, version: row.current_version, refs: d.meals.map((m) => mealRef(row.id, row.current_version, d.date, m.idx)) });
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export async function planDays(userId: string, from: string, to: string) {
  return asUser(userId, (c) => daysIn(c, from, to));
}

/** Una comida de una versión guardada (para «Me la comí tal cual» y el detalle). */
export async function plannedMealIn(c: PoolClient, ref: string): Promise<{ meal: PlanMeal; date: string; planId: string; version: number; current: number } | null> {
  const p = parseMealRef(ref);
  if (!p) return null;
  const plan = await planRow(c, p.planId);
  if (!plan) return null;
  const v = await versionRow(c, p.planId, p.version);
  const day = v?.days.find((d) => d.date === p.date);
  const meal = day?.meals.find((m) => m.idx === p.idx);
  return meal ? { meal, date: p.date, planId: p.planId, version: p.version, current: plan.current_version } : null;
}

export async function getPlannedMeal(userId: string, ref: string) {
  return asUser(userId, (c) => plannedMealIn(c, ref));
}

// ---------- Cambiar ----------

export type PlanOp =
  | { op: "swap_meal"; date: string; idx: number; recipeId: string }
  | { op: "swap_food"; date: string; idx: number; item: number; foodId: string }
  | { op: "portion"; date: string; idx: number; factor?: number; item?: number; grams?: number }
  | { op: "time"; date: string; idx: number; time: string }
  | { op: "lock"; date: string; idx: number; locked: boolean }
  | { op: "regenerate_day"; date: string }
  | { op: "regenerate"; from?: string; budget?: "bajo" | "medio" | "alto"; reuse?: boolean; usePantry?: boolean }
  | { op: "restore"; version: number }
  | { op: "swap_meals"; swaps: { date: string; idx: number; recipeId: string }[] }
  | { op: "fun"; date: string; idx: number; recipeId?: string; custom?: { name: string; items: { foodId: string; grams: number }[] } }
  | { op: "eat_out"; date: string; idx: number; place: Place; title: string; items: { foodId: string; grams: number }[] }
  | { op: "training"; date: string; trainings: { sport: string; time: string; durationMin: number; rpe?: number }[] };

export function parseOp(v: unknown): { op: PlanOp; baseVersion: number; opKey: string | null; preview: boolean } | { problem: string } {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (typeof x.baseVersion !== "number" || !Number.isInteger(x.baseVersion)) return { problem: "Falta la versión de la minuta." };
  const opKey = typeof x.opKey === "string" && KEY.test(x.opKey) ? x.opKey : null;
  const preview = x.preview === true;
  const date = isIsoDate(x.date) ? (x.date as string) : null;
  const idx = typeof x.idx === "number" && Number.isInteger(x.idx) && x.idx >= 0 && x.idx < 12 ? x.idx : null;
  const base = { baseVersion: x.baseVersion, opKey, preview };
  switch (x.op) {
    case "swap_meal":
      if (!date || idx === null || typeof x.recipeId !== "string" || !FOOD_ID.test(x.recipeId)) break;
      return { ...base, op: { op: "swap_meal", date, idx, recipeId: x.recipeId } };
    case "swap_food":
      if (!date || idx === null || typeof x.item !== "number" || typeof x.foodId !== "string" || !FOOD_ID.test(x.foodId)) break;
      return { ...base, op: { op: "swap_food", date, idx, item: x.item, foodId: x.foodId } };
    case "portion": {
      if (!date || idx === null) break;
      const factor = typeof x.factor === "number" && x.factor >= 0.5 && x.factor <= 2 ? x.factor : undefined;
      const grams = typeof x.grams === "number" && x.grams > 0 && x.grams <= 1500 ? Math.round(x.grams) : undefined;
      const item = typeof x.item === "number" ? x.item : undefined;
      if (factor === undefined && (grams === undefined || item === undefined)) break;
      return { ...base, op: { op: "portion", date, idx, factor, item, grams } };
    }
    case "time":
      if (!date || idx === null || typeof x.time !== "string" || !TIME.test(x.time)) break;
      return { ...base, op: { op: "time", date, idx, time: x.time } };
    case "lock":
      if (!date || idx === null || typeof x.locked !== "boolean") break;
      return { ...base, op: { op: "lock", date, idx, locked: x.locked } };
    case "regenerate_day":
      if (!date) break;
      return { ...base, op: { op: "regenerate_day", date } };
    case "regenerate": {
      const from = isIsoDate(x.from) ? (x.from as string) : undefined;
      const budget = x.budget === "bajo" || x.budget === "medio" || x.budget === "alto" ? x.budget : undefined;
      return { ...base, op: { op: "regenerate", ...(from ? { from } : {}), ...(budget ? { budget } : {}), ...(x.reuse === true ? { reuse: true } : {}), ...(x.usePantry === true ? { usePantry: true } : {}) } };
    }
    case "swap_meals": {
      if (!Array.isArray(x.swaps) || !x.swaps.length || x.swaps.length > 10) break;
      const swaps: { date: string; idx: number; recipeId: string }[] = [];
      for (const w of x.swaps) {
        const o = (w ?? {}) as Record<string, unknown>;
        if (!isIsoDate(o.date) || typeof o.idx !== "number" || !Number.isInteger(o.idx) || o.idx < 0 || o.idx > 11 || typeof o.recipeId !== "string" || !FOOD_ID.test(o.recipeId)) return { problem: "Cambio no válido." };
        swaps.push({ date: o.date as string, idx: o.idx, recipeId: o.recipeId });
      }
      return { ...base, op: { op: "swap_meals", swaps } };
    }
    case "fun": {
      if (!date || idx === null) break;
      const recipeId = typeof x.recipeId === "string" && FOOD_ID.test(x.recipeId) ? x.recipeId : undefined;
      const c = x.custom && typeof x.custom === "object" ? (x.custom as Record<string, unknown>) : null;
      const items = c && Array.isArray(c.items) ? parseItems(c.items) : null;
      const name = c && typeof c.name === "string" ? c.name.trim().slice(0, 60) : "";
      if (!recipeId && (!items || !items.length || !name)) break;
      return { ...base, op: { op: "fun", date, idx, ...(recipeId ? { recipeId } : { custom: { name, items: items! } }) } };
    }
    case "eat_out": {
      if (!date || idx === null || typeof x.place !== "string" || !(x.place in PLACES)) break;
      const items = Array.isArray(x.items) ? parseItems(x.items) : [];
      if (!items) break;
      const title = typeof x.title === "string" && x.title.trim() ? x.title.trim().slice(0, 60) : PLACES[x.place as Place];
      return { ...base, op: { op: "eat_out", date, idx, place: x.place as Place, title, items } };
    }
    case "training": {
      if (!date || !Array.isArray(x.trainings) || x.trainings.length > 4) break;
      const trainings: { sport: string; time: string; durationMin: number; rpe?: number }[] = [];
      for (const t of x.trainings) {
        const o = (t ?? {}) as Record<string, unknown>;
        if (typeof o.sport !== "string" || !SPORTS.some((s) => s.name === o.sport) || typeof o.time !== "string" || !TIME.test(o.time)) return { problem: "Entrenamiento no válido." };
        if (typeof o.durationMin !== "number" || !Number.isInteger(o.durationMin) || o.durationMin < 10 || o.durationMin > 600) return { problem: "La duración debe estar entre 10 y 600 minutos." };
        const rpe = typeof o.rpe === "number" && Number.isInteger(o.rpe) && o.rpe >= 1 && o.rpe <= 10 ? o.rpe : undefined;
        trainings.push({ sport: o.sport, time: o.time, durationMin: o.durationMin, ...(rpe ? { rpe } : {}) });
      }
      return { ...base, op: { op: "training", date, trainings } };
    }
    case "restore":
      if (typeof x.version !== "number" || !Number.isInteger(x.version) || x.version < 1) break;
      return { ...base, op: { op: "restore", version: x.version } };
  }
  return { problem: "Cambio no válido." };
}

function parseItems(v: unknown[]): { foodId: string; grams: number }[] | null {
  if (v.length > 12) return null;
  const out: { foodId: string; grams: number }[] = [];
  for (const i of v) {
    const o = (i ?? {}) as Record<string, unknown>;
    if (typeof o.foodId !== "string" || !FOOD_ID.test(o.foodId) || typeof o.grams !== "number" || !(o.grams > 0 && o.grams <= 1500)) return null;
    out.push({ foodId: o.foodId, grams: Math.round(o.grams) });
  }
  return out;
}

const REASON: Record<PlanOp["op"], string> = {
  swap_meal: "Cambio de plato",
  swap_food: "Cambio de ingrediente",
  portion: "Cambio de porción",
  time: "Cambio de horario",
  lock: "Comida bloqueada o desbloqueada",
  regenerate_day: "Día regenerado",
  regenerate: "Minuta regenerada",
  restore: "Versión restaurada",
  swap_meals: "Cambio de comidas",
  fun: "Momento FUN",
  eat_out: "Comida afuera",
  training: "Cambio de entrenamiento",
};

export type OpResult = { plan: PlanView; duplicate: boolean; preview?: { before: PlanDayOut[]; after: PlanDayOut[]; changes: string[] } };

/** Problemas de seguridad de una lista de días con las reglas ACTUALES (alergias declaradas después incluidas). */
function unsafe(days: PlanDayOut[], rules: FoodRules, foods: Catalog): string[] {
  const out = new Set<string>();
  for (const d of days) for (const m of d.meals) for (const i of m.items) if (!isRecommendable(i.foodId, rules)) out.add(`${foods.get(i.foodId)?.name ?? i.name}: ${rules.blocked[i.foodId] ?? "información de alérgenos incompleta"}`);
  return [...out];
}

export async function applyOp(userId: string, planId: string, input: unknown, today = localDate()): Promise<OpResult> {
  const parsed = parseOp(input);
  if ("problem" in parsed) throw new PlanError(400, parsed.problem);
  const { op, baseVersion, opKey, preview } = parsed;
  return asUser(userId, async (c) => {
    const plan = await planRow(c, planId, !preview);
    if (!plan) throw new PlanError(404, "No encontramos esa minuta.");
    if (opKey && !preview) {
      const done = await c.query<{ version: number }>("select version from app.meal_plan_version where plan_id = $1 and op_key = $2", [planId, opKey]);
      if (done.rows[0]) return { plan: (await viewIn(c, planId))!, duplicate: true };
    }
    if (plan.current_version !== baseVersion)
      throw new PlanError(409, "La minuta cambió en otro dispositivo. Revisa la versión actual antes de cambiarla.", { currentVersion: plan.current_version });
    const cur = (await versionRow(c, planId, baseVersion))!;
    const book = loadBook();
    const { foods, version: catalogVersion } = await planCatalog();
    const p = await person(c, today);
    const options = (cur.inputs.options ?? { variety: "media", cookMinutes: null, include: [], seed: planId }) as PlanOptions;
    const ctx = context(p, book, foods, options);
    const days: PlanDayOut[] = structuredClone(cur.days);
    const dayIdx = "date" in op ? days.findIndex((d) => d.date === op.date) : -1;
    if ("date" in op && dayIdx < 0) throw new PlanError(404, "Ese día no está en la minuta.");
    const day = dayIdx >= 0 ? days[dayIdx] : null;
    const meal = day && "idx" in op ? day.meals.find((m) => m.idx === op.idx) : null;
    if ("idx" in op && !meal) throw new PlanError(404, "Esa comida no está en la minuta.");
    const changes: string[] = [];
    let next = days;
    // Comidas ya registradas en el diario: ningún cambio de la minuta las regenera (el diario no se toca nunca).
    const logged = await loggedPlanMeals(c, planId);
    const isLogged = (date: string, m: PlanMeal) => logged.has(`${date}-${m.idx}`);
    let affected: string[] | null = "date" in op ? [op.date] : null;
    const regen = (target: PlanDayOut[], trainings: Training[], extra: Partial<PlanOptions> = {}) => {
      const locked: Record<string, PlanMeal> = {};
      for (const d of target)
        for (const m of d.meals)
          if (m.locked || isLogged(d.date, m)) {
            // Lo bloqueado se conserva, salvo que choque con una restricción estricta actual; lo registrado, siempre.
            if (isLogged(d.date, m) || m.items.every((i) => isRecommendable(i.foodId, p.rules))) locked[`${d.date}|${m.idx}`] = m;
            else changes.push(`${m.label} del ${d.date} se desbloqueó: ya no es compatible con tus restricciones.`);
          }
      const slots = (cur.inputs.slots as SlotConfig[]) ?? [];
      const seed = `${options.seed}|v${baseVersion + 1}`;
      const res = generatePlan(
        { dates: target.map((d) => d.date), slots, targets: p.targets, trainings, rules: p.rules, lifestyle: p.lifestyle, options: { ...options, ...extra, seed }, locked, history: [] },
        book,
        foods,
      );
      if (!res.ok) throw new PlanError(422, "No pudimos regenerar con tus restricciones actuales.", { problems: res.problems });
      return res.days;
    };

    switch (op.op) {
      case "swap_meal": {
        if (isLogged(day!.date, meal!)) throw new PlanError(409, "Esa comida ya está registrada en tu diario.");
        const r = book.recetas.find((x) => x.id === op.recipeId);
        const moment = meal!.slot === "post" || meal!.slot === "durante" ? "colacion" : meal!.slot;
        if (!r || !candidatesFor(moment, ctx).some((x) => x.id === r.id)) throw new PlanError(422, "Ese plato no es compatible con tus restricciones o con este momento del día.");
        const opt = mealAlternatives(meal!, ctx, { limit: 200 }).find((o) => o.recipeId === r.id) ?? { meal: mealFromRecipe(r, meal!.slot, meal!.time, meal!.idx, foods) };
        day!.meals[day!.meals.indexOf(meal!)] = { ...opt.meal, locked: meal!.locked };
        changes.push(`${meal!.label}: ${meal!.title} → ${r.nombre}`);
        break;
      }
      case "swap_food": {
        const it = meal!.items[op.item];
        if (!it) throw new PlanError(404, "Ese ingrediente no está en la comida.");
        const opt = foodAlternatives(it, ctx, 200).find((o) => o.foodId === op.foodId);
        if (!opt) throw new PlanError(422, "Ese cambio no es un intercambio válido o no es compatible con tus restricciones.");
        meal!.items[op.item] = opt.item;
        meal!.title = meal!.title.replace(new RegExp(shortName(it.name), "i"), shortName(opt.name).toLowerCase());
        meal!.recipeId = meal!.recipeId ? `${meal!.recipeId}` : null;
        meal!.note = `Cambiaste ${it.name.toLowerCase()} por ${opt.name.toLowerCase()}.`;
        changes.push(`${it.name} ${it.grams} ${it.basis} → ${opt.name} ${opt.grams} ${opt.item.basis}`);
        break;
      }
      case "portion": {
        if (op.factor !== undefined) {
          day!.meals[day!.meals.indexOf(meal!)] = { ...scaleMeal(meal!, op.factor, foods) };
          changes.push(`${meal!.label}: porción × ${op.factor}`);
        } else {
          const it = meal!.items[op.item!];
          const f = it && foods.get(it.foodId);
          if (!it || !f) throw new PlanError(404, "Ese ingrediente no está en la comida.");
          meal!.items[op.item!] = itemOf(f, op.grams!);
          changes.push(`${it.name}: ${it.grams} → ${op.grams} ${it.basis}`);
        }
        break;
      }
      case "time":
        changes.push(`${meal!.label}: ${meal!.time} → ${op.time}`);
        meal!.time = op.time;
        day!.meals.sort((a, b) => a.time.localeCompare(b.time));
        break;
      case "lock":
        meal!.locked = op.locked;
        changes.push(`${meal!.label} ${op.locked ? "bloqueada" : "desbloqueada"}`);
        break;
      case "regenerate_day": {
        next = days.map((d) => (d.date === op.date ? regen([d], p.trainings)[0] : d));
        changes.push(`Día ${op.date} regenerado (se mantienen las comidas bloqueadas y las ya registradas)`);
        break;
      }
      case "regenerate": {
        const from = op.from && op.from > today ? op.from : today;
        const target = days.filter((d) => d.date >= from);
        if (!target.length) throw new PlanError(422, "No quedan días por regenerar en esta minuta.");
        const extra: Partial<PlanOptions> = {
          ...(op.budget ? { budget: op.budget } : {}),
          ...(op.reuse ? { reuse: true } : {}),
          ...(op.usePantry || op.reuse ? { pantry: await pantryFoodIds(c, today) } : {}),
          ...((op.budget ?? options.budget ?? p.lifestyle.budget) === "bajo" ? { prices: await userPrices(c) } : {}),
        };
        const fresh = regen(target, p.trainings, extra);
        next = days.map((d) => fresh.find((n) => n.date === d.date) ?? d);
        affected = target.map((d) => d.date);
        changes.push(
          op.budget === "bajo"
            ? `Minuta más económica desde el ${from} (se mantienen tus restricciones, lo bloqueado y lo ya registrado)`
            : op.reuse
              ? `Minuta reorganizada para aprovechar tus compras desde el ${from}`
              : "Minuta regenerada (se mantienen las comidas bloqueadas y las ya registradas)",
        );
        break;
      }
      case "swap_meals": {
        affected = [...new Set(op.swaps.map((w) => w.date))];
        for (const w of op.swaps) {
          const d = days.find((x) => x.date === w.date);
          const m = d?.meals.find((x) => x.idx === w.idx);
          if (!d || !m) throw new PlanError(404, "Una de las comidas ya no está en la minuta.");
          if (isLogged(d.date, m)) throw new PlanError(409, `${m.label} del ${d.date} ya está registrada en tu diario: no la cambiamos.`);
          const r = book.recetas.find((x) => x.id === w.recipeId);
          const moment = m.slot === "post" || m.slot === "durante" ? "colacion" : m.slot;
          if (!r || !candidatesFor(moment, ctx).some((x) => x.id === r.id)) throw new PlanError(422, "Uno de los platos no es compatible con tus restricciones o con ese momento del día.");
          const opt = mealAlternatives(m, ctx, { limit: 200 }).find((o) => o.recipeId === r.id) ?? { meal: mealFromRecipe(r, m.slot, m.time, m.idx, foods) };
          d.meals[d.meals.indexOf(m)] = { ...opt.meal, locked: m.locked };
          changes.push(`${m.label} del ${d.date}: ${m.title} → ${r.nombre}`);
        }
        break;
      }
      case "fun": {
        if (isLogged(day!.date, meal!)) throw new PlanError(409, "Esa comida ya está registrada en tu diario.");
        let fun: PlanMeal;
        if (op.recipeId) {
          const r = book.recetas.find((x) => x.id === op.recipeId);
          if (!r) throw new PlanError(404, "No encontramos esa preparación.");
          const problem = recipeProblemFor(r, { ...ctx, options: { ...ctx.options, cookMinutes: null, allowFun: true } });
          if (problem) throw new PlanError(422, `No es compatible con tus restricciones: ${problem}.`);
          fun = mealFromRecipe(r, meal!.slot, meal!.time, meal!.idx, foods);
        } else {
          const items = op.custom!.items.map((i) => {
            const f = foods.get(i.foodId);
            if (!f || !f.usable) throw new PlanError(422, "Uno de los alimentos no está en el catálogo o no tiene datos completos.");
            return itemOf(f, i.grams);
          });
          fun = { ...meal!, recipeId: null, title: op.custom!.name, items, totals: totalsOf(items), instructions: [], minutes: null, activeMinutes: null, difficulty: null, equipment: [], cost: null, portable: false };
        }
        day!.meals[day!.meals.indexOf(meal!)] = { ...fun, fun: true, locked: true, note: "Momento FUN: una comida que disfrutas, planificada. No hace falta compensarla." };
        changes.push(`${meal!.label}: ${meal!.title} → ${fun.title} (Momento FUN)`);
        break;
      }
      case "eat_out": {
        if (isLogged(day!.date, meal!)) throw new PlanError(409, "Esa comida ya está registrada en tu diario.");
        const items = op.items.map((i) => {
          const f = foods.get(i.foodId);
          if (!f || !f.usable) throw new PlanError(422, "Uno de los alimentos no está en el catálogo o no tiene datos completos.");
          return itemOf(f, i.grams);
        });
        day!.meals[day!.meals.indexOf(meal!)] = {
          ...meal!,
          recipeId: null,
          title: `Afuera · ${PLACES[op.place]}: ${op.title}`,
          items,
          totals: totalsOf(items),
          instructions: [],
          minutes: null,
          activeMinutes: null,
          difficulty: null,
          equipment: [],
          cost: null,
          portable: false,
          locked: true,
          eatOut: { place: op.place, estimated: items.length > 0 },
          note: items.length ? ESTIMATE_NOTE : "Sin estimación: cuando sepas qué comiste, regístralo en tu diario.",
        };
        changes.push(`${meal!.label}: ${meal!.title} → comer afuera (${PLACES[op.place].toLowerCase()})`);
        break;
      }
      case "training": {
        if (op.date < today) throw new PlanError(422, "Los entrenamientos de días pasados se ajustan en el diario de entrenamiento; la minuta no cambia hacia atrás.");
        const others = p.trainings.filter((t) => t.date !== op.date);
        const mine: Training[] = op.trainings.map((t, i) => ({ id: `tr-${op.date}-${i}-${t.time.replace(":", "")}`, date: op.date, sport: t.sport, time: t.time, durationMin: t.durationMin, ...(t.rpe ? { rpe: t.rpe } : {}), done: false, source: "vida-real" }));
        const before = day!.target;
        const fresh = regen([day!], [...others, ...mine]);
        next = days.map((d) => (d.date === op.date ? fresh[0] : d));
        const after = fresh[0].target;
        const type = dayTypeFor(mine);
        changes.push(
          mine.length
            ? `Entrenamiento del ${op.date}: ${mine.map((t) => `${t.sport} ${t.durationMin} min a las ${t.time}`).join(", ")}`
            : `${op.date}: día de descanso`,
        );
        changes.push(`Referencia del día: ${before.kcal} → ${after.kcal} kcal (${type}). Se ajustan solo las comidas pendientes.`);
        if (!preview) {
          // Se guarda el entrenamiento en el estado de la persona (misma transacción): sin duplicar el del día.
          const st = await c.query<{ data: { trainings?: Training[] }; versions: Record<string, number> }>("select data, versions from app.user_state for update");
          const versions = { ...(st.rows[0]?.versions ?? {}) };
          versions.trainings = (versions.trainings ?? 0) + 1;
          const keep = (st.rows[0]?.data.trainings ?? []).filter((t) => t.date !== op.date || t.done);
          await c.query("update app.user_state set data = data || $1::jsonb, versions = $2::jsonb, updated_at = now()", [JSON.stringify({ trainings: [...keep, ...mine] }), JSON.stringify(versions)]);
        }
        break;
      }
      case "restore": {
        const old = await versionRow(c, planId, op.version);
        if (!old) throw new PlanError(404, "Esa versión no existe.");
        const bad = unsafe(old.days, p.rules, foods);
        if (bad.length) throw new PlanError(422, "Esa versión incluye alimentos que ya no son compatibles con tus restricciones.", { problems: bad });
        next = structuredClone(old.days);
        changes.push(`Se restauró la versión ${op.version}`);
        break;
      }
    }
    // Lo cambiado se recalcula y valida; ningún cambio puntual regenera el resto.
    next = next.map((d) => (affected && !affected.includes(d.date) ? d : refreshDay(d)));
    const bad = unsafe(next.filter((d) => !affected || affected.includes(d.date)), p.rules, foods);
    if (bad.length && op.op !== "lock" && op.op !== "time") throw new PlanError(422, "El cambio no es compatible con tus restricciones.", { problems: bad });
    if (preview) {
      const shown = affected ?? next.map((d) => d.date);
      return {
        plan: (await viewIn(c, planId))!,
        duplicate: false,
        preview: { before: cur.days.filter((d) => shown.includes(d.date)), after: next.filter((d) => shown.includes(d.date)), changes },
      };
    }
    const version = baseVersion + 1;
    await insertVersion(c, userId, planId, version, `${REASON[op.op]}: ${changes[0] ?? ""}`, opKey, { ...cur.inputs, ultimoCambio: op }, next, catalogVersion, book.version);
    await c.query("update app.meal_plan set current_version = $2, updated_at = now() where id = $1", [planId, version]);
    await syncShopping(c, userId, planId, version, next, book, foods);
    return { plan: (await viewIn(c, planId))!, duplicate: false };
  });
}

const shortName = (n: string) => n.split(/[ ,(]/)[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Alternativas para una comida (platos) y para cada ingrediente, con sus diferencias. Solo lectura. */
export async function alternatives(userId: string, ref: string, opts: { quick?: boolean; maxActive?: number | null; portable?: boolean } = {}, today = localDate()) {
  return asUser(userId, async (c) => {
    const found = await plannedMealIn(c, ref);
    if (!found) throw new PlanError(404, "No encontramos esa comida.");
    const plan = await planRow(c, found.planId);
    const v = await versionRow(c, found.planId, found.version);
    const book = loadBook();
    const { foods } = await planCatalog();
    const p = await person(c, today);
    const ctx = context(p, book, foods, (v?.inputs.options ?? { variety: "media", cookMinutes: null, include: [], seed: "x" }) as PlanOptions);
    return {
      meal: found.meal,
      date: found.date,
      planId: found.planId,
      version: found.version,
      currentVersion: plan?.current_version ?? found.version,
      meals: mealAlternatives(found.meal, ctx, { quick: opts.quick, maxActive: opts.maxActive, portable: opts.portable, limit: 8 }),
      foods: found.meal.items.map((it, i) => ({ item: i, foodId: it.foodId, options: foodAlternatives(it, ctx, 6) })),
    };
  });
}

/** Archiva una minuta (sigue visible en el historial). */
export async function archivePlan(userId: string, id: string) {
  return asUser(userId, async (c) => (await c.query("update app.meal_plan set status = 'archivada', updated_at = now() where id = $1", [id])).rowCount === 1);
}

// ---------- Lista de compras ----------

export type ShoppingItem = {
  id: string;
  foodId: string | null;
  name: string;
  category: string;
  needed: number | null;
  units: number | null;
  unitLabel: string | null;
  basis: "g" | "ml" | "unidad";
  estimated: boolean;
  qtyText: string | null;
  computedText: string | null;
  checked: boolean;
  atHome: boolean;
  manual: boolean;
  orphan: boolean;
  version: number;
  /** C3: cuánto quiere comprar la persona (texto), su precio y si ya pasó a la despensa. */
  buyText: string | null;
  priceClp: number | null;
  transferred: boolean;
  /** C3: lo que hay en la despensa (misma unidad) y lo que falta. null si no se puede comparar. */
  available: number | null;
  missing: number | null;
  availableText: string | null;
  missingText: string | null;
};

type ShopRow = {
  id: string; food_id: string | null; name: string; category: string; needed: string | null; units: number | null; unit_label: string | null;
  basis: "g" | "ml" | "unidad"; estimated: boolean; qty_text: string | null; checked: boolean; at_home: boolean; manual: boolean; orphan: boolean; version: number;
  buy_text: string | null; price_clp: number | null; transferred_at: Date | null;
};

function shopView(r: ShopRow, have?: Map<string, number>, crudoDe?: Record<string, string>): ShoppingItem {
  const needed = r.needed === null ? null : Number(r.needed);
  // Disponible en la despensa: el mismo alimento (o su versión cocida/cruda) en la misma unidad. Nunca se supone.
  let available: number | null = null;
  if (have && r.food_id && r.basis !== "unidad") {
    // Solo el mismo alimento: la lista está en crudo y no se mezclan gramos cocidos con crudos.
    void crudoDe;
    available = have.get(r.food_id) ?? 0;
  }
  const basis = r.basis === "ml" ? "ml" : "g";
  const missing = needed != null && available != null ? Math.max(0, needed - available) : null;
  const computed =
    needed === null || r.orphan ? null : r.units ? unitsText(r.units, needed, r.basis === "ml" ? "ml" : "g") : fmtQty(needed, r.basis === "ml" ? "ml" : "g");
  return {
    id: r.id,
    foodId: r.food_id,
    name: r.name,
    category: r.category,
    needed,
    units: r.units,
    unitLabel: r.unit_label,
    basis: r.basis,
    estimated: r.estimated,
    qtyText: r.qty_text,
    computedText: computed,
    checked: r.checked,
    atHome: r.at_home,
    manual: r.manual,
    orphan: r.orphan,
    version: r.version,
    buyText: r.buy_text ?? null,
    priceClp: r.price_clp ?? null,
    transferred: !!r.transferred_at,
    available,
    missing,
    availableText: available ? fmtQty(available, basis) : null,
    missingText: missing != null && available ? (missing > 0 ? fmtQty(missing, basis) : "nada") : null,
  };
}

/**
 * Recalcula lo que pide la minuta sin borrar en silencio lo que la persona hizo: si un ítem ya no se necesita y lo
 * había marcado o editado, queda como «ya no está en la minuta»; si no lo tocó, se quita. Los manuales no se tocan.
 */
async function syncShopping(c: PoolClient, userId: string, planId: string, version: number, days: PlanDayOut[], book: RecipeBook, foods: Catalog) {
  // Las comidas del grupo se compran en la lista del grupo: no se cuentan dos veces (fase C4).
  const needs: ShopNeed[] = consolidate(days.map((d) => ({ ...d, meals: d.meals.filter((m) => !m.shared) })), book, foods);
  const existing = (await c.query<ShopRow>("select * from app.shopping_item where plan_id = $1 and not manual and food_id is not null", [planId])).rows;
  const byFood = new Map(existing.map((r) => [r.food_id!, r]));
  for (const n of needs) {
    const prev = byFood.get(n.foodId);
    if (prev) {
      await c.query(
        `update app.shopping_item set needed = $2, units = $3, unit_label = $4, estimated = $5, name = $6, category = $7, basis = $8,
           orphan = false, plan_version = $9, version = version + 1, updated_at = now() where id = $1`,
        [prev.id, n.buyGrams, n.units, n.unitLabel, n.estimated, n.name.slice(0, 80), n.category, n.basis, version],
      );
      byFood.delete(n.foodId);
    } else {
      await c.query(
        `insert into app.shopping_item (user_id, plan_id, food_id, name, category, needed, units, unit_label, basis, estimated, plan_version)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [userId, planId, n.foodId, n.name.slice(0, 80), n.category, n.buyGrams, n.units, n.unitLabel, n.basis, n.estimated, version],
      );
    }
  }
  for (const r of byFood.values()) {
    if (r.checked || r.at_home || r.qty_text || r.buy_text || r.price_clp) await c.query("update app.shopping_item set orphan = true, needed = 0, plan_version = $2, version = version + 1, updated_at = now() where id = $1", [r.id, version]);
    else await c.query("delete from app.shopping_item where id = $1", [r.id]);
  }
}

/** Minuta para compras: la indicada, o la activa que cubre hoy, o la más reciente. */
export async function shoppingPlan(c: PoolClient, planId: string | null, today: string): Promise<PlanRow | null> {
  if (planId) return planRow(c, planId);
  const r = await c.query<PlanRow>(
    `select ${PLAN_COLS} from app.meal_plan where status = 'activa' order by (start_date <= $1 and end_date >= $1) desc, (end_date >= $1) desc, created_at desc limit 1`,
    [today],
  );
  return r.rows[0] ?? null;
}

export async function getShopping(userId: string, planId: string | null, today = localDate()) {
  return asUser(userId, async (c) => {
    const plan = await shoppingPlan(c, planId, today);
    if (!plan) return { plan: null, items: [] as ShoppingItem[] };
    const rows = (await c.query<ShopRow>("select * from app.shopping_item where plan_id = $1 order by manual, category, name", [plan.id])).rows;
    const have = new Map<string, number>();
    for (const p of await pantryRows(c))
      if (p.foodId && p.quantity && p.unit !== "unidad" && pantryState(p.expiresOn, today) !== "vencido") have.set(p.foodId, (have.get(p.foodId) ?? 0) + p.quantity);
    const book = loadBook();
    const items = rows.map((r) => shopView(r, have, book.crudo_de));
    const per100 = await userPrices(c);
    const toBuy = items.filter((i) => !i.orphan && !i.atHome && (i.priceClp || (!i.manual && i.foodId && (i.missing ?? i.needed ?? 0) > 0)));
    // Un ítem con precio anotado en la lista cuenta por ese precio; el resto, con el precio por 100 g que la persona guardó.
    const withPrice = toBuy.filter((i) => i.priceClp);
    const needs = toBuy.filter((i) => !i.priceClp).map((i) => ({ foodId: i.foodId, name: i.name, grams: i.missing ?? i.needed ?? 0 }));
    const budget = await budgetRow(c);
    const days = Math.round((Date.parse(`${dateOnly(plan.end_date)}T12:00:00Z`) - Date.parse(`${dateOnly(plan.start_date)}T12:00:00Z`)) / 86_400_000) + 1;
    const base = estimateCost(needs, per100);
    const estimate = { ...base, knownClp: base.knownClp + withPrice.reduce((a, i) => a + i.priceClp!, 0), priced: base.priced + withPrice.length, total: base.total + withPrice.length, complete: base.missing.length === 0 && base.total + withPrice.length > 0 };
    return { plan: summary(plan), items, cost: { ...estimate, check: checkBudget(budget ? { period: budget.period, amountClp: budget.amountClp } : null, estimate, days) } };
  });
}

export async function addShoppingItem(userId: string, planId: string, v: unknown) {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const name = typeof x.name === "string" ? x.name.trim().slice(0, 80) : "";
  if (!name) throw new PlanError(422, "Escribe qué quieres agregar.");
  const qty = typeof x.qtyText === "string" ? x.qtyText.trim().slice(0, 40) || null : null;
  return asUser(userId, async (c) => {
    if (!(await planRow(c, planId))) throw new PlanError(404, "No encontramos esa minuta.");
    const r = await c.query<ShopRow>(
      "insert into app.shopping_item (user_id, plan_id, name, category, qty_text, manual, basis) values ($1, $2, $3, 'Otros', $4, true, 'unidad') returning *",
      [userId, planId, name, qty],
    );
    return shopView(r.rows[0]);
  });
}

export async function updateShoppingItem(userId: string, id: string, v: unknown) {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (typeof x.version !== "number") throw new PlanError(400, "Falta la versión.");
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new PlanError(404, "No encontramos ese ítem.");
  return asUser(userId, async (c) => {
    const cur = (await c.query<ShopRow>("select * from app.shopping_item where id = $1 for update", [id])).rows[0];
    if (!cur) throw new PlanError(404, "No encontramos ese ítem.");
    if (cur.version !== x.version) throw new PlanError(409, "Este ítem cambió en otro dispositivo.", { current: shopView(cur) });
    const checked = typeof x.checked === "boolean" ? x.checked : cur.checked;
    const atHome = typeof x.atHome === "boolean" ? x.atHome : cur.at_home;
    const qty = x.qtyText === null ? null : typeof x.qtyText === "string" ? x.qtyText.trim().slice(0, 40) || null : cur.qty_text;
    const buy = x.buyText === null ? null : typeof x.buyText === "string" ? x.buyText.trim().slice(0, 40) || null : cur.buy_text;
    const price =
      x.priceClp === null ? null : typeof x.priceClp === "number" && Number.isInteger(x.priceClp) && x.priceClp > 0 && x.priceClp <= 10_000_000 ? x.priceClp : cur.price_clp;
    const r = await c.query<ShopRow>(
      "update app.shopping_item set checked = $2, at_home = $3, qty_text = $4, buy_text = $5, price_clp = $6, version = version + 1, updated_at = now() where id = $1 returning *",
      [id, checked, atHome, qty, buy, price],
    );
    return shopView(r.rows[0]);
  });
}

/**
 * Pasa a la despensa lo comprado (marcado) que aún no se pasó. Lo comprado no se da por consumido. Idempotente:
 * cada ítem se pasa una sola vez. La cantidad es la que la persona indicó; si no indicó, la necesaria (g o ml).
 */
export async function transferToPantry(userId: string, planId: string, ids: string[] | null, today = localDate()) {
  return asUser(userId, async (c) => {
    const rows = (await c.query<ShopRow>("select * from app.shopping_item where plan_id = $1 and checked and transferred_at is null for update", [planId])).rows.filter((r) => !ids || ids.includes(r.id));
    const moved: string[] = [];
    for (const r of rows) {
      const grams = r.basis !== "unidad" && r.needed != null && Number(r.needed) > 0 ? Math.round(Number(r.needed)) : null;
      const unit = r.basis === "unidad" ? "unidad" : r.basis;
      const quantity = r.basis === "unidad" ? (r.units ?? null) : (r.units && r.unit_label ? null : grams);
      await c.query(
        `insert into app.pantry_item (user_id, food_id, name, quantity, unit, added_on, source, shopping_item_id, location)
         values ($1, $2, $3, $4, $5, $6, 'compras', $7, null) on conflict do nothing`,
        [userId, r.food_id, r.name, quantity ?? (r.units ? r.units : grams), r.units && !grams ? "unidad" : unit, today, r.id],
      );
      await c.query("update app.shopping_item set transferred_at = now(), version = version + 1, updated_at = now() where id = $1", [r.id]);
      moved.push(r.name);
    }
    return { moved };
  });
}

export async function deleteShoppingItem(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return false;
  return asUser(userId, async (c) => (await c.query("delete from app.shopping_item where id = $1 and (manual or orphan)", [id])).rowCount === 1);
}

// ---------- Peso real de unidades (corrección C1) ----------

export async function setFoodUnit(userId: string, v: unknown) {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const foodId = typeof x.foodId === "string" && FOOD_ID.test(x.foodId) ? x.foodId : null;
  const grams = typeof x.grams === "number" && x.grams > 0 && x.grams <= 2000 ? Math.round(x.grams * 10) / 10 : null;
  const name = typeof x.name === "string" && x.name.trim() ? x.name.trim().slice(0, 40) : "unidad";
  if (!foodId || !grams) throw new PlanError(422, "Indica el alimento y cuántos gramos pesa una unidad.");
  return asUser(userId, async (c) => {
    await c.query(
      `insert into app.food_unit (user_id, food_id, name, grams) values ($1, $2, $3, $4)
       on conflict (user_id, food_id) do update set name = excluded.name, grams = excluded.grams, updated_at = now()`,
      [userId, foodId, name, grams],
    );
    return { foodId, name, grams };
  });
}

export async function deleteFoodUnit(userId: string, foodId: string) {
  return asUser(userId, async (c) => (await c.query("delete from app.food_unit where food_id = $1", [foodId])).rowCount === 1);
}


// ---------- Límite simple de uso (generar y PDF son las operaciones más costosas) ----------

const hits = new Map<string, number[]>();
/** true si la persona puede hacer otra operación de este tipo (por defecto 12 por minuto). */
export function allowPlanOp(userId: string, kind: "generar" | "pdf" | "cambio", perMinute = kind === "cambio" ? 60 : 12, now = Date.now()) {
  const key = `${kind}|${userId}`;
  const list = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= perMinute) return false;
  list.push(now);
  hits.set(key, list);
  return true;
}

// ---------- PDF ----------


/** Lo que el PDF necesita además de la minuta: catálogo, recetas, alternativas compatibles y la lista guardada. */
export async function pdfData(userId: string, id: string, version: number | undefined, wholePlan: boolean, today = localDate()) {
  return asUser(userId, async (c) => {
    const plan = await viewIn(c, id, version);
    if (!plan) return null;
    const book = loadBook();
    const { foods } = await planCatalog();
    const ctx0 = await loadPlanContext(c, today);
    const p = { rules: ctx0.rules, lifestyle: sanitizeLifestyle(ctx0.state.lifestyle) };
    const options = (plan.inputs.options ?? { variety: "media", cookMinutes: null, include: [], seed: id }) as PlanOptions;
    const ctx: Context = { book, foods, rules: p.rules, lifestyle: p.lifestyle, options };
    let shopping: ShoppingItem[] | null = null;
    if (wholePlan && plan.shownVersion === plan.version) {
      const rows = (await c.query<ShopRow>("select * from app.shopping_item where plan_id = $1 order by category, name", [id])).rows;
      shopping = rows.length ? rows.map((r) => shopView(r)) : null;
    }
    const pdf: PdfContext = {
      book,
      foods,
      shopping,
      alternatives: (m) => (m.slot === "durante" ? [] : mealAlternatives(m, ctx, { limit: 2 }).map((o) => o.title)),
    };
    const name = typeof (ctx0.body?.name) === "string" && ctx0.body.name.trim() ? ctx0.body.name.trim().slice(0, 60) : null;
    return { plan, pdf, name };
  });
}

// ---------- Fase C4: comidas del grupo en la minuta personal ----------

export type SharedEntry = { date: string; key: string; slot: SlotConfig["slot"]; meal: PlanMeal };

/**
 * Lleva a la minuta personal las porciones que la persona ACEPTÓ (nunca antes). Crea una versión nueva por minuta
 * afectada; no toca comidas ya registradas en el diario; no reajusta las otras comidas del día (solo recalcula
 * totales y avisos). Las comidas de las que la persona ya no participa dejan de estar marcadas como del grupo.
 */
export async function applySharedMealsIn(
  c: PoolClient,
  userId: string,
  entries: SharedEntry[],
  removedKeys: string[],
  shared: { planId: string; version: number; group: string; modes: Record<string, string> },
  opKey: string,
): Promise<{ plans: { planId: string; version: number }[]; applied: number; skipped: string[] }> {
  const dates = [...new Set([...entries.map((e) => e.date), ...removedKeys.map((k) => k.split("|")[0])])].sort();
  if (!dates.length) return { plans: [], applied: 0, skipped: [] };
  const covering = await daysIn(c, dates[0], dates[dates.length - 1]);
  const byPlan = new Map<string, string[]>();
  for (const d of covering) byPlan.set(d.planId, [...(byPlan.get(d.planId) ?? []), d.date]);
  const book = loadBook();
  const { foods } = await planCatalog();
  const out: { planId: string; version: number }[] = [];
  let applied = 0;
  const skipped: string[] = [];
  for (const [planId, planDates] of byPlan) {
    const plan = await planRow(c, planId, true);
    if (!plan) continue;
    const key = `${opKey}-${planId.slice(0, 8)}`.slice(0, 80);
    const done = await c.query<{ version: number }>("select version from app.meal_plan_version where plan_id = $1 and op_key = $2", [planId, key]);
    if (done.rows[0]) {
      out.push({ planId, version: done.rows[0].version });
      continue;
    }
    const v = await versionRow(c, planId, plan.current_version);
    if (!v) continue;
    const logged = await loggedPlanMeals(c, planId);
    let changed = false;
    const days = v.days.map((d) => {
      if (!planDates.includes(d.date)) return d;
      let meals = [...d.meals];
      for (const e of entries.filter((x) => x.date === d.date)) {
        const i = meals.findIndex((m) => m.shared?.key === e.key) >= 0 ? meals.findIndex((m) => m.shared?.key === e.key) : meals.findIndex((m) => m.slot === e.slot);
        const mark = { planId: shared.planId, version: shared.version, key: e.key, mode: shared.modes[e.key] ?? "compartida", group: shared.group };
        if (i >= 0) {
          if (logged.has(`${d.date}-${meals[i].idx}`)) {
            skipped.push(`${d.date} ${meals[i].label}: ya está en tu diario`);
            continue;
          }
          meals[i] = { ...e.meal, idx: meals[i].idx, locked: true, shared: mark };
        } else {
          const idx = Math.max(-1, ...meals.map((m) => m.idx)) + 1;
          meals.push({ ...e.meal, idx, locked: true, shared: mark });
        }
        applied++;
        changed = true;
      }
      meals = meals.map((m) =>
        m.shared && removedKeys.includes(m.shared.key) && !entries.some((e) => e.key === m.shared!.key)
          ? ((changed = true), { ...m, shared: undefined, locked: false, note: "Ya no es una comida del grupo: puedes mantenerla o cambiarla." })
          : m,
      );
      meals.sort((a, b) => a.time.localeCompare(b.time));
      return refreshDay({ ...d, meals });
    });
    if (!changed) continue;
    const next = plan.current_version + 1;
    await insertVersion(c, userId, planId, next, `Comidas del grupo «${shared.group}» aceptadas`.slice(0, 120), key, v.inputs, days, v.catalog_version, v.recipes_version);
    await c.query("update app.meal_plan set current_version = $2, updated_at = now() where id = $1", [planId, next]);
    await syncShopping(c, userId, planId, next, days, book, foods);
    out.push({ planId, version: next });
  }
  return { plans: out, applied, skipped };
}

/** Lo que piden las comidas individuales (no del grupo) de la persona entre dos fechas, por alimento. */
export async function individualNeedsIn(c: PoolClient, from: string, to: string): Promise<{ foodId: string; grams: number }[]> {
  const days = await daysIn(c, from, to);
  const by = new Map<string, number>();
  for (const d of days) for (const m of d.meals) if (!m.shared && !m.eatOut) for (const it of m.items) by.set(it.foodId, (by.get(it.foodId) ?? 0) + it.grams);
  return [...by].map(([foodId, grams]) => ({ foodId, grams: Math.round(grams) }));
}

/** Fechas de un rango que la persona ya tiene cubiertas por alguna minuta activa. */
export async function coveredDates(c: PoolClient, from: string, to: string): Promise<string[]> {
  return (await daysIn(c, from, to)).map((d) => d.date);
}
