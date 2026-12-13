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
  const include = Array.isArray(x.include) ? x.include.filter((i): i is string => typeof i === "string" && FOOD_ID.test(i)).slice(0, 10) : [];
  const idempotencyKey = typeof x.idempotencyKey === "string" && KEY.test(x.idempotencyKey) ? x.idempotencyKey : null;
  return { period, start, slots: slots.sort((a, b) => a.time.localeCompare(b.time)), variety, cookMinutes, include, idempotencyKey };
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

async function viewIn(c: PoolClient, id: string, version?: number): Promise<PlanView | null> {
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

type Person = { rules: FoodRules; lifestyle: Lifestyle; targets: ReturnType<typeof computeTargets>; trainings: Training[]; prefsSummary: string[] };

async function person(c: PoolClient, today: string): Promise<Person> {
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

function context(p: Person, book: RecipeBook, foods: Catalog, options: PlanOptions): Context {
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
      const options: PlanOptions = { variety: req.variety, cookMinutes: req.cookMinutes, include: req.include, seed: `${userId.slice(0, 8)}|${req.start}|${Date.now()}` };
      const result = generatePlan(
        { dates, slots: req.slots, targets: p.targets, trainings: p.trainings, rules: p.rules, lifestyle: p.lifestyle, options, history: await recentRecipes(c, req.start) },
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
  | { op: "regenerate" }
  | { op: "restore"; version: number };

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
    case "regenerate":
      return { ...base, op: { op: "regenerate" } };
    case "restore":
      if (typeof x.version !== "number" || !Number.isInteger(x.version) || x.version < 1) break;
      return { ...base, op: { op: "restore", version: x.version } };
  }
  return { problem: "Cambio no válido." };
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

    switch (op.op) {
      case "swap_meal": {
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
      case "regenerate_day":
      case "regenerate": {
        const target = op.op === "regenerate" ? days : [day!];
        const locked: Record<string, PlanMeal> = {};
        for (const d of target)
          for (const m of d.meals)
            if (m.locked) {
              // Una comida bloqueada se conserva, salvo que choque con una restricción estricta actual.
              if (m.items.every((i) => isRecommendable(i.foodId, p.rules))) locked[`${d.date}|${m.idx}`] = m;
              else changes.push(`${m.label} del ${d.date} se desbloqueó: ya no es compatible con tus restricciones.`);
            }
        const slots = (cur.inputs.slots as SlotConfig[]) ?? [];
        const seed = `${options.seed}|v${baseVersion + 1}`;
        const res = generatePlan(
          { dates: target.map((d) => d.date), slots, targets: p.targets, trainings: p.trainings, rules: p.rules, lifestyle: p.lifestyle, options: { ...options, seed }, locked, history: [] },
          book,
          foods,
        );
        if (!res.ok) throw new PlanError(422, "No pudimos regenerar con tus restricciones actuales.", { problems: res.problems });
        next = days.map((d) => res.days.find((n) => n.date === d.date) ?? d);
        changes.push(op.op === "regenerate" ? "Minuta completa regenerada (se mantienen las comidas bloqueadas)" : `Día ${op.date} regenerado`);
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
    next = next.map((d) => ("date" in op && d.date !== op.date ? d : refreshDay(d)));
    const bad = unsafe(next.filter((d) => !("date" in op) || d.date === op.date), p.rules, foods);
    if (bad.length && op.op !== "lock" && op.op !== "time") throw new PlanError(422, "El cambio no es compatible con tus restricciones.", { problems: bad });
    if (preview) {
      const affected = "date" in op ? [op.date] : next.map((d) => d.date);
      return {
        plan: (await viewIn(c, planId))!,
        duplicate: false,
        preview: { before: cur.days.filter((d) => affected.includes(d.date)), after: next.filter((d) => affected.includes(d.date)), changes },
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
export async function alternatives(userId: string, ref: string, opts: { quick?: boolean } = {}, today = localDate()) {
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
      meals: mealAlternatives(found.meal, ctx, { quick: opts.quick, limit: 8 }),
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
};

type ShopRow = {
  id: string; food_id: string | null; name: string; category: string; needed: string | null; units: number | null; unit_label: string | null;
  basis: "g" | "ml" | "unidad"; estimated: boolean; qty_text: string | null; checked: boolean; at_home: boolean; manual: boolean; orphan: boolean; version: number;
};

function shopView(r: ShopRow): ShoppingItem {
  const needed = r.needed === null ? null : Number(r.needed);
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
  };
}

/**
 * Recalcula lo que pide la minuta sin borrar en silencio lo que la persona hizo: si un ítem ya no se necesita y lo
 * había marcado o editado, queda como «ya no está en la minuta»; si no lo tocó, se quita. Los manuales no se tocan.
 */
async function syncShopping(c: PoolClient, userId: string, planId: string, version: number, days: PlanDayOut[], book: RecipeBook, foods: Catalog) {
  const needs: ShopNeed[] = consolidate(days, book, foods);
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
    if (r.checked || r.at_home || r.qty_text) await c.query("update app.shopping_item set orphan = true, needed = 0, plan_version = $2, version = version + 1, updated_at = now() where id = $1", [r.id, version]);
    else await c.query("delete from app.shopping_item where id = $1", [r.id]);
  }
}

/** Minuta para compras: la indicada, o la activa que cubre hoy, o la más reciente. */
async function shoppingPlan(c: PoolClient, planId: string | null, today: string): Promise<PlanRow | null> {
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
    return { plan: summary(plan), items: rows.map(shopView) };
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
    const r = await c.query<ShopRow>(
      "update app.shopping_item set checked = $2, at_home = $3, qty_text = $4, version = version + 1, updated_at = now() where id = $1 returning *",
      [id, checked, atHome, qty],
    );
    return shopView(r.rows[0]);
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
      shopping = rows.length ? rows.map(shopView) : null;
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
