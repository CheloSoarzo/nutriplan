// Minuta del grupo (fase C4.2). El servidor calcula con el motor de porciones (core/household.ts) usando solo los
// perfiles de planificación de quienes dieron su consentimiento; guarda versiones inmutables; cada persona ve su
// porción (y la de otra solo si esa persona lo autorizó); nada entra a una minuta personal sin que la persona lo
// acepte; compras, despensa, presupuesto y meal prep del grupo sin datos privados. Sin IA.
import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { addDays, isIsoDate, localDate } from "@/core/dates";
import { MEAL_PRESETS, SLOT_LABEL, itemOf, type Catalog, type Moment, type PlanDayOut, type PlanMeal, type RecipeBook } from "@/core/planner";
import { planShared, sharedAlternatives, type Member, type MemberProfile, type Portion, type SharedDay, type SharedMeal, type SharingInput } from "@/core/household";
import { consolidate, qtyText, unitsText } from "@/core/plan-shopping";
import { estimateCost, pricePer100, budgetForDays } from "@/core/budget";
import { planMealPrep, type PrepOptions } from "@/core/meal-prep";
import { pantryState } from "@/core/food-safety";
import { asUser } from "./db";
import { PERIOD_DAYS, PlanError, applySharedMealsIn, generate, individualNeedsIn, coveredDates, loadBook, planCatalog, type Period, type SharedEntry } from "./plans";
import { myHouseholdId, planningProfiles, syncMyProfile, type PlanningProfile } from "./households";
import { pantryRows, priceRows } from "./kitchen-data";
import { recordEvent } from "./events";

export const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s);
const KEY = /^[A-Za-z0-9_-]{8,80}$/;
const MOMENTS: Moment[] = ["desayuno", "colacion", "almuerzo", "once", "cena"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type HhInputs = {
  sharing: Record<string, Partial<Record<Moment, string[]>>>;
  times: Partial<Record<Moment, string>>;
  options: { variety: "poca" | "media" | "mucha"; share?: "almuerzo" | "parejo"; budget?: "bajo" | "medio" | "alto"; usePantry: boolean; seed: string; cookMinutes?: number | null };
  force: Record<string, string>;
  eatOut: Record<string, string>;
  portionFactor: Record<string, Record<string, number>>;
  swapFood: Record<string, { from: string; to: string; userId: string | "todos" }>;
  lockedKeys: string[];
  /** Huella de las porciones de cada persona (para saber si una versión nueva le cambia algo). Sin contenido. */
  digests: Record<string, string>;
  generatedAt: string;
};

type HhPlanRow = { id: string; household_id: string; period: Period; start_date: string; end_date: string; current_version: number; status: string; created_at: Date };
type HhVersionRow = { version: number; reason: string; inputs: HhInputs; days: SharedDay[]; status: string; invalid_reason: string | null; created_at: Date; catalog_version: string; recipes_version: string; created_by: string | null };

const HH_COLS = "id, household_id, period, to_char(start_date, 'YYYY-MM-DD') as start_date, to_char(end_date, 'YYYY-MM-DD') as end_date, current_version, status, created_at";

async function hhPlanRow(c: PoolClient, id: string, lock = false) {
  if (!isUuid(id)) return null;
  return (await c.query<HhPlanRow>(`select ${HH_COLS} from app.household_plan where id = $1${lock ? " for update" : ""}`, [id])).rows[0] ?? null;
}
async function hhVersion(c: PoolClient, id: string, v: number) {
  return (await c.query<HhVersionRow>("select * from app.household_plan_version where plan_id = $1 and version = $2", [id, v])).rows[0] ?? null;
}

async function requireHousehold(c: PoolClient) {
  const hid = await myHouseholdId(c);
  if (!hid) throw new PlanError(404, "No perteneces a un grupo.");
  return hid;
}
async function canEdit(c: PoolClient, hid: string, what: "plan" | "shopping" | "pantry") {
  return (await c.query<{ ok: boolean }>("select app.can_edit_household($1, $2) as ok", [hid, what])).rows[0].ok;
}
async function requireEdit(c: PoolClient, hid: string, what: "plan" | "shopping" | "pantry") {
  if (!(await canEdit(c, hid, what)))
    throw new PlanError(
      403,
      what === "plan"
        ? "El grupo está restringido (modalidad vencida o más integrantes que su capacidad). Pueden ver y salir, pero no cambiar lo compartido."
        : `No tienes permiso para cambiar ${what === "shopping" ? "las compras" : "la despensa"} del grupo, o el grupo está restringido.`,
      { reason: "permiso" },
    );
}

function slotsFor(p: PlanningProfile & { slots?: Moment[] }): Moment[] {
  return p.slots?.length ? p.slots : MEAL_PRESETS["4"];
}

/** Integrantes con su perfil de planificación (solo de quienes autorizaron). Nunca sale de este módulo. */
async function members(c: PoolClient, hid: string): Promise<(Member & { role: string; sharePortions: boolean; includeIndividual: boolean; consented: boolean })[]> {
  const rows = await planningProfiles(c, hid);
  return rows.map((r) => ({
    id: r.user_id,
    name: r.display_name,
    role: r.role,
    sharePortions: r.share_portions,
    includeIndividual: r.include_individual,
    consented: r.consented,
    profile: r.profile ? ({ ...r.profile, slots: slotsFor(r.profile) } as MemberProfile) : null,
  }));
}

const digest = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);

function sharingInput(inp: HhInputs, mem: Member[], dates: string[], extra: { pantry?: string[]; prices?: Record<string, number> }): SharingInput {
  return {
    dates,
    sharing: inp.sharing,
    times: inp.times,
    members: mem,
    options: { variety: inp.options.variety, share: inp.options.share, budget: inp.options.budget, seed: inp.options.seed, cookMinutes: inp.options.cookMinutes ?? null, ...extra },
    force: inp.force,
    eatOut: inp.eatOut,
    portionFactor: inp.portionFactor,
    swapFood: inp.swapFood,
  };
}

/** Recalcula una versión completa desde sus entradas. Lo no tocado queda igual: cada comida fija su receta (force). */
async function compute(c: PoolClient, hid: string, inp: HhInputs, dates: string[]) {
  const mem = await members(c, hid);
  const book = loadBook();
  const { foods, version: catalogVersion } = await planCatalog();
  const extra: { pantry?: string[]; prices?: Record<string, number> } = {};
  if (inp.options.usePantry) extra.pantry = (await pantryRows(c, false, hid)).filter((p) => p.foodId).map((p) => p.foodId!);
  if (inp.options.budget === "bajo") extra.prices = pricePer100(await priceRows(c, hid));
  const res = planShared(sharingInput(inp, mem, dates, extra), book, foods);
  // Fijar recetas y marcar bloqueadas.
  const force: Record<string, string> = {};
  for (const d of res.days)
    for (const m of d.meals) {
      if (m.recipeId) force[m.key] = m.recipeId;
      if (inp.lockedKeys.includes(m.key)) m.locked = true;
    }
  const digests: Record<string, string> = {};
  for (const [uid, p] of Object.entries(res.portions)) digests[uid] = digest(Object.entries(p).sort().map(([k, m]) => [k, m.recipeId, m.items.map((i) => [i.foodId, i.grams])]));
  return { res, inputs: { ...inp, force: { ...inp.force, ...force }, digests }, mem, book, foods, catalogVersion };
}

async function saveVersion(
  c: PoolClient,
  userId: string,
  hid: string,
  planId: string,
  version: number,
  reason: string,
  opKey: string | null,
  computed: Awaited<ReturnType<typeof compute>>,
) {
  const { res, inputs, book, foods, catalogVersion } = computed;
  await c.query(
    `insert into app.household_plan_version (plan_id, household_id, version, reason, op_key, inputs, days, catalog_version, recipes_version, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [planId, hid, version, reason.slice(0, 120), opKey, JSON.stringify(inputs), JSON.stringify(res.days), catalogVersion, book.version, userId],
  );
  for (const [uid, p] of Object.entries(res.portions))
    await c.query("insert into app.household_plan_portion (plan_id, version, household_id, user_id, portions) values ($1, $2, $3, $4, $5)", [
      planId,
      version,
      hid,
      uid,
      JSON.stringify(p),
    ]);
  if (version > 1) await c.query("update app.household_plan set current_version = $2, updated_at = now() where id = $1", [planId, version]);
  await syncHouseholdShopping(c, userId, hid, planId, version, res.days, book, foods);
}

// ---------- Generar ----------

function parseSharing(v: unknown, memberIds: string[], dates: string[]): { sharing: HhInputs["sharing"]; problem?: string } {
  const x = (v && typeof v === "object" ? v : {}) as { default?: unknown; days?: unknown };
  const pick = (o: unknown): Partial<Record<Moment, string[]>> | null => {
    if (!o || typeof o !== "object") return null;
    const out: Partial<Record<Moment, string[]>> = {};
    for (const [k, list] of Object.entries(o as Record<string, unknown>)) {
      if (!MOMENTS.includes(k as Moment)) return null;
      if (!Array.isArray(list) || list.some((id) => typeof id !== "string" || !memberIds.includes(id))) return null;
      out[k as Moment] = [...new Set(list as string[])];
    }
    return out;
  };
  const def = pick(x.default ?? {});
  if (!def) return { sharing: {}, problem: "Revisa qué comidas comparten y quiénes participan." };
  const sharing: HhInputs["sharing"] = {};
  const per = (x.days && typeof x.days === "object" ? x.days : {}) as Record<string, unknown>;
  for (const d of dates) {
    const o = per[d] !== undefined ? pick(per[d]) : def;
    if (!o) return { sharing: {}, problem: "Revisa la configuración de un día." };
    sharing[d] = o;
  }
  return { sharing };
}

export async function generateHouseholdPlan(userId: string, v: unknown, today = localDate()) {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const period = (["dia", "semana", "quincena", "mes"] as const).find((p) => p === x.period);
  if (!period) throw new PlanError(422, "Elige día, semana, 15 días o mes.");
  const start = typeof x.start === "string" && isIsoDate(x.start) ? x.start : today;
  if (start < today || start > addDays(today, 30)) throw new PlanError(422, "La minuta del grupo parte hoy o dentro de los próximos 30 días.");
  const key = typeof x.idempotencyKey === "string" && KEY.test(x.idempotencyKey) ? x.idempotencyKey : null;
  const variety = x.variety === "poca" || x.variety === "mucha" ? x.variety : "media";
  const budget = x.budget === "bajo" || x.budget === "medio" || x.budget === "alto" ? x.budget : undefined;
  const times: HhInputs["times"] = {};
  if (x.times && typeof x.times === "object")
    for (const [k, t] of Object.entries(x.times as Record<string, unknown>)) if (MOMENTS.includes(k as Moment) && typeof t === "string" && TIME.test(t)) times[k as Moment] = t;
  const dates = Array.from({ length: PERIOD_DAYS[period] }, (_, i) => addDays(start, i));
  const out = await asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "plan");
    if (key) {
      const f = await c.query<{ id: string }>("select id from app.household_plan where household_id = $1 and idempotency_key = $2", [hid, key]);
      if (f.rows[0]) return { id: f.rows[0].id, hid, duplicate: true };
    }
    await syncMyProfile(c, userId, today);
    const ids = (await planningProfiles(c, hid)).map((r) => r.user_id);
    const { sharing, problem } = parseSharing(x.sharing, ids, dates);
    if (problem) throw new PlanError(422, problem);
    if (!Object.values(sharing).some((d) => Object.values(d).some((l) => (l ?? []).length)))
      throw new PlanError(422, "Elige al menos una comida para compartir.");
    const inputs: HhInputs = {
      sharing,
      times,
      options: { variety, budget, usePantry: x.usePantry === true, seed: `${hid.slice(0, 8)}|${start}|${Date.now()}`, share: x.share === "parejo" ? "parejo" : "almuerzo" },
      force: {},
      eatOut: {},
      portionFactor: {},
      swapFood: {},
      lockedKeys: [],
      digests: {},
      generatedAt: new Date().toISOString(),
    };
    const computed = await compute(c, hid, inputs, dates);
    const count = computed.res.days.reduce((a, d) => a + d.meals.length, 0);
    if (!count) throw new PlanError(422, "No pudimos armar comidas compartidas compatibles.", { problems: [...computed.res.problems, ...computed.res.days.flatMap((d) => d.notices)] });
    const p = await c.query<{ id: string }>(
      "insert into app.household_plan (household_id, period, start_date, end_date, idempotency_key, created_by) values ($1, $2, $3, $4, $5, $6) returning id",
      [hid, period, start, dates[dates.length - 1], key, userId],
    );
    await saveVersion(c, userId, hid, p.rows[0].id, 1, "Minuta del grupo generada", null, computed);
    return { id: p.rows[0].id, hid, duplicate: false };
  });
  if (!out.duplicate) void recordEvent("minuta_grupo_generada", userId, out.hid);
  const plan = await getHouseholdPlan(userId, out.id);
  return { plan, duplicate: out.duplicate };
}

// ---------- Ver ----------

export type MealView = SharedMeal & {
  participantNames: string[];
  excludedNames: string[];
  variantsView: { name: string; text: string }[];
  mine: PlanMeal | null;
  /** Porciones de otras personas que autorizaron mostrarlas. */
  others: { name: string; items: { name: string; grams: number; measure: string | null; basis: "g" | "ml" }[]; kcal: number }[];
  hiddenPortions: number;
};

export async function viewHouseholdPlan(c: PoolClient, userId: string, id: string, version?: number) {
  const p = await hhPlanRow(c, id);
  if (!p) return null;
  const v = await hhVersion(c, id, version ?? p.current_version);
  if (!v) return null;
  const names = new Map<string, string>(
    (await c.query<{ user_id: string; display_name: string; status: string }>("select user_id, display_name, status from app.household_member where household_id = $1", [p.household_id])).rows.map((r) => [
      r.user_id,
      r.status === "activo" ? r.display_name : `${r.display_name} (ya no está)`,
    ]),
  );
  const portions = (await c.query<{ user_id: string; portions: Record<string, Portion> }>("select user_id, portions from app.household_plan_portion where plan_id = $1 and version = $2", [id, v.version])).rows;
  const mine = portions.find((r) => r.user_id === userId)?.portions ?? {};
  const others = portions.filter((r) => r.user_id !== userId);
  const responses = (await c.query<{ user_id: string; version: number; decision: string; at: Date }>("select user_id, version, decision, at from app.household_plan_response where plan_id = $1 order by version", [id])).rows;
  const participants = new Set(v.days.flatMap((d) => d.meals.flatMap((m) => m.participants)));
  const lastAccepted = (uid: string) => [...responses].reverse().find((r) => r.user_id === uid && r.decision === "aceptada");
  const acceptedDigest = async (uid: string) => {
    const r = lastAccepted(uid);
    if (!r) return null;
    if (r.version === v.version) return v.inputs.digests?.[uid] ?? null;
    return (await hhVersion(c, id, r.version))?.inputs.digests?.[uid] ?? null;
  };
  const status: { userId: string; name: string; state: "aceptada" | "rechazada" | "pendiente" | "sin_cambios" }[] = [];
  for (const uid of participants) {
    const here = responses.find((r) => r.user_id === uid && r.version === v.version);
    const dig = v.inputs.digests?.[uid];
    const prev = await acceptedDigest(uid);
    status.push({
      userId: uid,
      name: names.get(uid) ?? "Integrante",
      state: here ? (here.decision as "aceptada" | "rechazada") : prev && prev === dig ? "sin_cambios" : "pendiente",
    });
  }
  const myState = status.find((s) => s.userId === userId)?.state ?? null;
  const versions = (await c.query<{ version: number; reason: string; created_at: Date; status: string }>("select version, reason, created_at, status from app.household_plan_version where plan_id = $1 order by version desc limit 50", [id])).rows;
  const days = v.days.map((d) => ({
    ...d,
    meals: d.meals.map(
      (m): MealView => ({
        ...m,
        participantNames: m.participants.map((u) => names.get(u) ?? "Integrante"),
        excludedNames: m.excluded.map((u) => names.get(u) ?? "Integrante"),
        variantsView: m.variants.map((x) => ({ name: names.get(x.userId) ?? "Integrante", text: `${x.toName} en vez de ${x.fromName}` })),
        mine: mine[m.key] ?? null,
        others: others
          .filter((o) => o.portions[m.key])
          .map((o) => ({
            name: names.get(o.user_id) ?? "Integrante",
            items: o.portions[m.key].items.map((i) => ({ name: i.name, grams: i.grams, measure: i.measure, basis: i.basis })),
            kcal: Math.round(o.portions[m.key].totals.kcal),
          })),
        hiddenPortions: m.participants.filter((u) => u !== userId && !others.some((o) => o.user_id === u && o.portions[m.key])).length,
      }),
    ),
  }));
  return {
    id: p.id,
    period: p.period,
    start: p.start_date,
    end: p.end_date,
    version: p.current_version,
    shownVersion: v.version,
    status: p.status,
    versionStatus: v.status,
    invalidReason: v.invalid_reason,
    reason: v.reason,
    days,
    responses: status,
    myState,
    needsMyResponse: myState === "pendiente" && v.version === p.current_version && v.status === "vigente",
    lockedKeys: v.inputs.lockedKeys ?? [],
    versions: versions.map((x) => ({ version: x.version, reason: x.reason, status: x.status, createdAt: x.created_at.toISOString() })),
    privacy:
      "Las cantidades totales y las variantes pueden dejar deducir la porción o una restricción de otra persona. Cada porción individual solo se muestra si su dueña lo autorizó.",
  };
}

export async function getHouseholdPlan(userId: string, id: string, version?: number) {
  return asUser(userId, async (c) => {
    await requireHousehold(c);
    const view = await viewHouseholdPlan(c, userId, id, version);
    if (!view) throw new PlanError(404, "No encontramos esa minuta del grupo.");
    return view;
  });
}

export async function listHouseholdPlans(userId: string) {
  return asUser(userId, async (c) => {
    const hid = await myHouseholdId(c);
    if (!hid) return { plans: [] };
    const r = await c.query<HhPlanRow>(`select ${HH_COLS} from app.household_plan where household_id = $1 and status = 'activa' order by start_date desc, created_at desc limit 30`, [hid]);
    return { plans: r.rows.map((p) => ({ id: p.id, period: p.period, start: p.start_date, end: p.end_date, version: p.current_version })) };
  });
}

// ---------- Cambiar (siempre una propuesta nueva; nada se aplica a minutas personales sin aceptación) ----------

const OPS = ["swap_meal", "fun", "eat_out", "quick", "participants", "portion", "swap_food", "lock", "regenerate_day", "regenerate", "refresh", "restore"] as const;
type Op = (typeof OPS)[number];

export async function householdOptions(userId: string, planId: string, key: string, opts: { fun?: boolean; maxActive?: number | null }) {
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    const p = await hhPlanRow(c, planId);
    if (!p || p.household_id !== hid) throw new PlanError(404, "No encontramos esa minuta del grupo.");
    const v = (await hhVersion(c, planId, p.current_version))!;
    const meal = v.days.flatMap((d) => d.meals).find((m) => m.key === key);
    const slot = (key.split("|")[1] ?? "") as Moment;
    if (!MOMENTS.includes(slot)) throw new PlanError(422, "Comida inválida.");
    const mem = await members(c, hid);
    const parts = (meal?.participants ?? v.inputs.sharing[key.split("|")[0]]?.[slot] ?? []).map((u) => mem.find((m) => m.id === u)?.profile).filter((x): x is MemberProfile => !!x?.plannable);
    const { foods } = await planCatalog();
    return {
      options: sharedAlternatives(slot, parts, mem, loadBook(), foods, { seed: planId, maxActive: opts.maxActive, fun: opts.fun, exclude: meal?.recipeId ? [meal.recipeId] : [], limit: 12 }),
      note: "Solo aparecen preparaciones compatibles con todas las personas de esta comida.",
    };
  });
}

export async function applyHouseholdOp(userId: string, planId: string, body: unknown, today = localDate()) {
  const x = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const op = OPS.find((o) => o === x.op) as Op | undefined;
  if (!op) throw new PlanError(422, "Cambio desconocido.");
  if (typeof x.baseVersion !== "number") throw new PlanError(422, "Falta la versión.");
  const opKey = typeof x.opKey === "string" && KEY.test(x.opKey) ? x.opKey : null;
  const preview = x.preview === true;
  const key = typeof x.key === "string" && /^\d{4}-\d{2}-\d{2}\|[a-z]+$/.test(x.key) ? x.key : null;
  const out = await asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "plan");
    const p = await hhPlanRow(c, planId, !preview);
    if (!p || p.household_id !== hid) throw new PlanError(404, "No encontramos esa minuta del grupo.");
    if (opKey && !preview) {
      const done = await c.query<{ version: number }>("select version from app.household_plan_version where plan_id = $1 and op_key = $2", [planId, opKey]);
      if (done.rows[0]) return { duplicate: true, hid };
    }
    if (x.baseVersion !== p.current_version) throw new PlanError(409, "La minuta del grupo cambió mientras la mirabas. Revisa la versión nueva.", { version: p.current_version });
    const cur = (await hhVersion(c, planId, p.current_version))!;
    const dates = Array.from({ length: 1 + Math.round((Date.parse(p.end_date) - Date.parse(p.start_date)) / 86_400_000) }, (_, i) => addDays(p.start_date, i));
    let inp: HhInputs = structuredClone(cur.inputs);
    inp.lockedKeys ??= [];
    let reason = "";
    const needKey = () => {
      if (!key || !dates.includes(key.split("|")[0])) throw new PlanError(422, "Elige una comida de esta minuta.");
      return key;
    };
    const isLocked = (k: string) => inp.lockedKeys.includes(k);
    switch (op) {
      case "swap_meal":
      case "fun": {
        const k = needKey();
        if (isLocked(k)) throw new PlanError(409, "Esa comida está bloqueada. Desbloquéala para cambiarla.");
        if (typeof x.recipeId !== "string") throw new PlanError(422, "Elige un plato.");
        const r = loadBook().recetas.find((y) => y.id === x.recipeId);
        if (!r) throw new PlanError(404, "Ese plato no existe.");
        if (op === "fun" && !r.etiquetas.includes("fun")) throw new PlanError(422, "Elige un plato del Momento FUN.");
        inp.force[k] = r.id;
        delete inp.eatOut[k];
        delete inp.swapFood[k];
        if (op === "fun" && Array.isArray(x.participants)) setParticipants(inp, k, x.participants);
        reason = op === "fun" ? `Momento FUN: ${r.nombre}` : `Cambio de plato: ${r.nombre}`;
        break;
      }
      case "eat_out": {
        const k = needKey();
        const place = typeof x.place === "string" && x.place.trim() ? x.place.trim().slice(0, 40) : null;
        if (!place) throw new PlanError(422, "Indica dónde van a comer.");
        inp.eatOut[k] = place;
        reason = `Comen afuera (${place})`;
        break;
      }
      case "quick": {
        const k = needKey();
        const max = typeof x.maxActive === "number" && [0, 5, 10, 15, 30].includes(x.maxActive) ? x.maxActive : null;
        if (max === null) throw new PlanError(422, "Elige cuánto tiempo tienen.");
        if (typeof x.recipeId !== "string") throw new PlanError(422, "Elige una opción rápida.");
        const r = loadBook().recetas.find((y) => y.id === x.recipeId);
        if (!r || r.activo > Math.max(10, max)) throw new PlanError(422, "Esa opción no cabe en ese tiempo.");
        inp.force[k] = r.id;
        delete inp.eatOut[k];
        reason = max === 0 ? `Hoy no cocinan: ${r.nombre}` : `Más rápida (${max} min): ${r.nombre}`;
        break;
      }
      case "participants": {
        const k = needKey();
        setParticipants(inp, k, x.participants);
        reason = "Cambio de quiénes comen juntos";
        break;
      }
      case "portion": {
        const k = needKey();
        const f = typeof x.factor === "number" && x.factor >= 0.5 && x.factor <= 1.5 ? Math.round(x.factor * 20) / 20 : null;
        if (f === null) throw new PlanError(422, "La porción va entre 50 % y 150 %.");
        // Solo la propia porción.
        (inp.portionFactor[k] ??= {})[userId] = f;
        reason = "Una persona ajustó su porción";
        break;
      }
      case "swap_food": {
        const k = needKey();
        if (typeof x.from !== "string" || typeof x.to !== "string") throw new PlanError(422, "Elige el ingrediente.");
        const scope = x.scope === "yo" ? userId : "todos";
        inp.swapFood[k] = { from: x.from, to: x.to, userId: scope };
        reason = scope === "todos" ? "Cambio de acompañamiento" : "Una persona cambió un ingrediente de su porción";
        break;
      }
      case "lock": {
        const k = needKey();
        inp.lockedKeys = x.locked === false ? inp.lockedKeys.filter((y) => y !== k) : [...new Set([...inp.lockedKeys, k])];
        reason = x.locked === false ? "Comida desbloqueada" : "Comida bloqueada";
        break;
      }
      case "regenerate_day": {
        const date = typeof x.date === "string" && dates.includes(x.date) ? x.date : null;
        if (!date) throw new PlanError(422, "Elige un día de esta minuta.");
        for (const k of Object.keys(inp.force)) if (k.startsWith(`${date}|`) && !isLocked(k)) delete inp.force[k];
        inp.options = { ...inp.options, seed: `${inp.options.seed}|${date}|${Date.now()}` };
        reason = `Día ${date} regenerado`;
        break;
      }
      case "regenerate": {
        for (const k of Object.keys(inp.force)) if (!isLocked(k)) delete inp.force[k];
        if (x.budget === "bajo" || x.budget === "medio" || x.budget === "alto") inp.options.budget = x.budget;
        inp.options = { ...inp.options, seed: `${inp.options.seed}|r${Date.now()}` };
        reason = x.budget === "bajo" ? "Regenerada para gastar menos" : "Minuta del grupo regenerada";
        break;
      }
      case "refresh":
        reason = "Porciones recalculadas con los perfiles actuales";
        break;
      case "restore": {
        const target = typeof x.version === "number" ? await hhVersion(c, planId, x.version) : null;
        if (!target) throw new PlanError(404, "Esa versión no existe.");
        inp = structuredClone(target.inputs);
        reason = `Versión ${target.version} restaurada`;
        break;
      }
    }
    const computed = await compute(c, hid, inp, dates);
    if (computed.res.problems.length && (op === "swap_meal" || op === "fun" || op === "swap_food"))
      throw new PlanError(422, computed.res.problems[0], { problems: computed.res.problems });
    if (preview) return { preview: diff(cur.days, computed.res.days, cur.inputs.digests, computed.inputs.digests, userId), problems: computed.res.problems, hid };
    await saveVersion(c, userId, hid, planId, p.current_version + 1, reason, opKey, computed);
    return { duplicate: false, hid, problems: computed.res.problems };
  });
  if ("preview" in out) return { preview: out.preview, problems: out.problems };
  if (op === "fun") void recordEvent("momento_fun_usado", userId, out.hid);
  if (op === "eat_out" || op === "quick") void recordEvent("vida_real_usado", userId, out.hid);
  return { plan: await getHouseholdPlan(userId, planId), duplicate: out.duplicate, problems: "problems" in out ? out.problems : [] };
}

function setParticipants(inp: HhInputs, k: string, list: unknown) {
  const [date, slot] = k.split("|") as [string, Moment];
  if (!Array.isArray(list) || list.some((u) => typeof u !== "string")) throw new PlanError(422, "Elige quiénes participan.");
  const day = (inp.sharing[date] ??= {});
  day[slot] = [...new Set(list as string[])];
}

function diff(before: SharedDay[], after: SharedDay[], d0: Record<string, string>, d1: Record<string, string>, me: string) {
  const changes: string[] = [];
  const all = new Set([...before.flatMap((d) => d.meals.map((m) => m.key)), ...after.flatMap((d) => d.meals.map((m) => m.key))]);
  const find = (days: SharedDay[], k: string) => days.flatMap((d) => d.meals).find((m) => m.key === k);
  for (const k of [...all].sort()) {
    const a = find(before, k);
    const b = find(after, k);
    const [date, slot] = k.split("|");
    const label = `${SLOT_LABEL[slot as Moment] ?? slot} del ${date}`;
    if (!a && b) changes.push(`${label}: nueva comida compartida (${b.title}).`);
    else if (a && !b) changes.push(`${label}: deja de ser compartida.`);
    else if (a && b && (a.title !== b.title || a.participants.join() !== b.participants.join() || a.totals.map((i) => i.grams).join() !== b.totals.map((i) => i.grams).join()))
      changes.push(`${label}: ${a.title === b.title ? "cambian cantidades o participantes" : `${a.title} → ${b.title}`}.`);
  }
  return {
    changes,
    affectsMe: d0[me] !== d1[me],
    note: "Es una propuesta: cada persona decide si la lleva a su minuta personal. Lo registrado en los diarios no cambia.",
  };
}

// ---------- Responder ----------

export async function respondHouseholdPlan(userId: string, planId: string, body: unknown, today = localDate()) {
  const x = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const decision = x.decision === "aceptada" || x.decision === "rechazada" ? x.decision : null;
  if (!decision) throw new PlanError(422, "Indica si aceptas o rechazas.");
  if (typeof x.version !== "number") throw new PlanError(422, "Falta la versión.");
  const opKey = typeof x.opKey === "string" && KEY.test(x.opKey) ? x.opKey : `resp-${planId.slice(0, 8)}-${x.version}-${userId.slice(0, 8)}`;
  // 1) Que la persona tenga minuta personal en esas fechas (si no, se genera la suya, con SUS datos).
  const pre = await asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    const p = await hhPlanRow(c, planId);
    if (!p || p.household_id !== hid) throw new PlanError(404, "No encontramos esa minuta del grupo.");
    const mine = (await c.query<{ portions: Record<string, Portion> }>("select portions from app.household_plan_portion where plan_id = $1 and version = $2 and user_id = $3", [planId, x.version, userId])).rows[0];
    const dates = Object.keys(mine?.portions ?? {}).map((k) => k.split("|")[0]);
    const covered = dates.length ? await coveredDates(c, dates.sort()[0], dates.sort()[dates.length - 1]) : [];
    return { p, missing: [...new Set(dates.filter((d) => !covered.includes(d) && d >= today))].sort() };
  });
  if (decision === "aceptada" && pre.missing.length) {
    const all = pre.p.start_date >= today && pre.missing.length === PERIOD_DAYS[pre.p.period];
    if (all) await generate(userId, { period: pre.p.period, start: pre.p.start_date, idempotencyKey: `${opKey}-gen`.slice(0, 80) }, today);
    else for (const d of pre.missing) await generate(userId, { period: "dia", start: d, idempotencyKey: `${opKey}-${d}`.slice(0, 80) }, today);
  }
  const out = await asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    const p = await hhPlanRow(c, planId, true);
    if (!p || p.household_id !== hid) throw new PlanError(404, "No encontramos esa minuta del grupo.");
    const prior = (await c.query<{ decision: string }>("select decision from app.household_plan_response where plan_id = $1 and version = $2 and user_id = $3", [planId, x.version, userId])).rows[0];
    if (prior) return { duplicate: true, hid };
    if (x.version !== p.current_version) throw new PlanError(409, "Hay una versión más nueva de la minuta del grupo. Revísala.", { version: p.current_version });
    const v = (await hhVersion(c, planId, p.current_version))!;
    if (v.status !== "vigente") throw new PlanError(409, "Esta propuesta ya no es válida (cambió una persona del grupo). Recalculen la minuta.");
    const mine = (await c.query<{ portions: Record<string, Portion> }>("select portions from app.household_plan_portion where plan_id = $1 and version = $2 and user_id = $3", [planId, v.version, userId])).rows[0];
    if (!mine) throw new PlanError(404, "No participas en esta minuta del grupo.");
    const prevAcc = (
      await c.query<{ version: number }>("select version from app.household_plan_response where plan_id = $1 and user_id = $2 and decision = 'aceptada' order by version desc limit 1", [planId, userId])
    ).rows[0];
    const prevKeys = prevAcc
      ? Object.keys((await c.query<{ portions: Record<string, Portion> }>("select portions from app.household_plan_portion where plan_id = $1 and version = $2 and user_id = $3", [planId, prevAcc.version, userId])).rows[0]?.portions ?? {})
      : [];
    if (decision === "aceptada") {
      const group = (await c.query<{ name: string }>("select name from app.household where id = $1", [hid])).rows[0].name;
      const entries: SharedEntry[] = Object.entries(mine.portions)
        .filter(([k]) => k.split("|")[0] >= today)
        .map(([k, m]) => ({ date: k.split("|")[0], key: k, slot: k.split("|")[1] as Moment, meal: stripPortion(m) }));
      const modes = Object.fromEntries(Object.entries(mine.portions).map(([k, m]) => [k, m.householdMode]));
      const removed = prevKeys.filter((k) => !mine.portions[k]);
      const applied = await applySharedMealsIn(c, userId, entries, removed, { planId, version: v.version, group, modes }, opKey);
      const main = applied.plans[0];
      await c.query(
        "insert into app.household_plan_response (plan_id, version, household_id, user_id, decision, personal_plan_id, personal_version) values ($1, $2, $3, $4, 'aceptada', $5, $6)",
        [planId, v.version, hid, userId, main?.planId ?? null, main?.version ?? null],
      );
      await publishIndividualNeeds(c, userId, hid, planId, p.start_date, p.end_date);
      return { duplicate: false, hid, applied: applied.applied, skipped: applied.skipped };
    }
    // Rechazar: la persona sale de las comidas que cambiaron desde lo último que aceptó (o de todas si nunca aceptó).
    await c.query("insert into app.household_plan_response (plan_id, version, household_id, user_id, decision) values ($1, $2, $3, $4, 'rechazada')", [planId, v.version, hid, userId]);
    const changedKeys = Object.keys(mine.portions).filter((k) => !prevAcc || !prevKeys.includes(k) || v.inputs.digests?.[userId] !== undefined);
    const inp: HhInputs = structuredClone(v.inputs);
    for (const k of changedKeys) {
      const [date, slot] = k.split("|") as [string, Moment];
      const list = inp.sharing[date]?.[slot];
      if (list) inp.sharing[date]![slot] = list.filter((u) => u !== userId);
    }
    if (await canEdit(c, hid, "plan")) {
      const dates = Array.from({ length: 1 + Math.round((Date.parse(p.end_date) - Date.parse(p.start_date)) / 86_400_000) }, (_, i) => addDays(p.start_date, i));
      const computed = await compute(c, hid, inp, dates);
      await saveVersion(c, userId, hid, planId, p.current_version + 1, "Una persona prefirió no participar en algunas comidas", null, computed);
    }
    return { duplicate: false, hid, applied: 0, skipped: [] as string[] };
  });
  if (decision === "aceptada" && !out.duplicate) void recordEvent("propuesta_aceptada", userId, out.hid);
  return { plan: await getHouseholdPlan(userId, planId), duplicate: out.duplicate, applied: "applied" in out ? out.applied : 0, skipped: "skipped" in out ? out.skipped : [] };
}

function stripPortion(m: Portion): PlanMeal {
  const { key: _k, householdMode: _h, servingOf: _s, ...meal } = m;
  void _k;
  void _h;
  void _s;
  return meal;
}

async function publishIndividualNeeds(c: PoolClient, userId: string, hid: string, planId: string, from: string, to: string) {
  const inc = (await c.query<{ include_individual: boolean }>("select include_individual from app.household_member where household_id = $1 and user_id = $2 and status = 'activo'", [hid, userId])).rows[0];
  if (!inc?.include_individual) {
    await c.query("delete from app.household_individual_need where user_id = $1 and plan_id = $2", [userId, planId]);
    return;
  }
  const needs = await individualNeedsIn(c, from, to);
  await c.query(
    `insert into app.household_individual_need (user_id, household_id, plan_id, needs, updated_at) values ($1, $2, $3, $4, now())
     on conflict (user_id, plan_id) do update set needs = excluded.needs, updated_at = now()`,
    [userId, hid, planId, JSON.stringify(needs)],
  );
}

/** Revocar consentimiento (o salir): sus porciones y propuestas pendientes que dependían de sus datos quedan inválidas. */
export async function invalidateProposalsFor(c: PoolClient, hid: string, userId: string) {
  const plans = (await c.query<{ id: string; current_version: number }>("select id, current_version from app.household_plan where household_id = $1 and status = 'activa'", [hid])).rows;
  for (const p of plans) {
    const mine = await c.query("select 1 from app.household_plan_portion where plan_id = $1 and version = $2 and user_id = $3", [p.id, p.current_version, userId]);
    if (!mine.rowCount) continue;
    await c.query(
      "update app.household_plan_version set status = 'invalidada', invalid_reason = 'Una persona retiró su autorización: recalculen la minuta del grupo.' where plan_id = $1 and version = $2 and status = 'vigente'",
      [p.id, p.current_version],
    );
  }
  await c.query("delete from app.household_plan_portion where household_id = $1 and user_id = $2", [hid, userId]);
  await c.query("delete from app.household_individual_need where household_id = $1 and user_id = $2", [hid, userId]);
}

// ---------- Compras del grupo ----------

/** Días del grupo en la forma del motor individual (cantidades TOTALES), para compras, meal prep y PDF. */
export function asPlanDays(days: SharedDay[], foods: Catalog, extra?: PlanMeal[]): PlanDayOut[] {
  const out: PlanDayOut[] = days.map((d) => ({
    date: d.date,
    weekday: d.weekday,
    type: "descanso",
    target: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    trainings: [],
    meals: d.meals
      .filter((m) => m.mode !== "afuera" && m.totals.length)
      .map((m, i) => ({
        idx: i,
        slot: m.slot,
        label: m.label,
        time: m.time,
        recipeId: m.recipeId,
        title: m.title,
        items: m.totals,
        totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null },
        instructions: m.instructions,
        minutes: m.minutes,
        activeMinutes: m.activeMinutes,
        difficulty: null,
        equipment: m.equipment,
        cost: null,
        portable: m.portable,
        locked: m.locked,
        servings: m.servings,
        ...(m.fun ? { fun: true } : {}),
      })),
    totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null },
    status: "ok",
    notices: [],
  }));
  if (extra?.length && out.length) out[0] = { ...out[0], meals: [...out[0].meals, ...extra] };
  void foods;
  return out;
}

type HShopRow = {
  id: string; food_id: string | null; name: string; category: string; needed: string | null; units: number | null; unit_label: string | null; basis: "g" | "ml" | "unidad";
  estimated: boolean; qty_text: string | null; buy_text: string | null; price_clp: number | null; checked: boolean; manual: boolean; orphan: boolean; transferred_at: Date | null;
  version: number; updated_by: string | null; updated_at: Date;
};

async function syncHouseholdShopping(c: PoolClient, userId: string, hid: string, planId: string, version: number, days: SharedDay[], book: RecipeBook, foods: Catalog) {
  // Lo individual de quienes lo autorizaron: solo la suma por alimento (sin saber de quién es cada cantidad).
  const ind = (await c.query<{ food_id: string; grams: string }>("select food_id, grams from app.household_individual_needs($1)", [planId])).rows;
  const extra: PlanMeal[] = ind.length
    ? [
        {
          idx: 999,
          slot: "almuerzo",
          label: "Individual",
          time: "00:00",
          recipeId: null,
          title: "Comidas individuales incluidas",
          items: ind.map((r) => foods.get(r.food_id)).filter(Boolean).map((f) => itemOf(f!, Math.round(Number(ind.find((r) => r.food_id === f!.id)!.grams)))),
          totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null },
          instructions: [],
          minutes: null,
          activeMinutes: null,
          difficulty: null,
          equipment: [],
          cost: null,
          portable: false,
          locked: false,
        },
      ]
    : [];
  const needs = consolidate(asPlanDays(days, foods, extra), book, foods);
  const existing = (await c.query<HShopRow>("select * from app.household_shopping_item where plan_id = $1 and not manual and food_id is not null", [planId])).rows;
  const byFood = new Map(existing.map((r) => [r.food_id!, r]));
  for (const n of needs) {
    const prev = byFood.get(n.foodId);
    if (prev) {
      // Solo si cambió lo que pide la minuta: recalcular al mirar no pisa la versión ni el autor del último cambio.
      const same = Number(prev.needed ?? -1) === Number(n.buyGrams) && (prev.units ?? null) === (n.units ?? null) && !prev.orphan && prev.basis === n.basis;
      if (!same)
        await c.query(
          `update app.household_shopping_item set needed = $2, units = $3, unit_label = $4, estimated = $5, name = $6, category = $7, basis = $8,
             orphan = false, plan_version = $9, version = version + 1, updated_at = now() where id = $1`,
          [prev.id, n.buyGrams, n.units, n.unitLabel, n.estimated, n.name.slice(0, 80), n.category, n.basis, version],
        );
      byFood.delete(n.foodId);
    } else {
      await c.query(
        `insert into app.household_shopping_item (household_id, plan_id, food_id, name, category, needed, units, unit_label, basis, estimated, plan_version, updated_by)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [hid, planId, n.foodId, n.name.slice(0, 80), n.category, n.buyGrams, n.units, n.unitLabel, n.basis, n.estimated, version, userId],
      );
    }
  }
  for (const r of byFood.values()) {
    if (r.orphan) continue;
    if (r.checked || r.qty_text || r.buy_text || r.price_clp)
      await c.query("update app.household_shopping_item set orphan = true, needed = 0, plan_version = $2, version = version + 1, updated_at = now() where id = $1", [r.id, version]);
    else await c.query("delete from app.household_shopping_item where id = $1", [r.id]);
  }
}

export async function getHouseholdShopping(userId: string, planId: string | null, today = localDate()) {
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    const plan = planId
      ? await hhPlanRow(c, planId)
      : (await c.query<HhPlanRow>(`select ${HH_COLS} from app.household_plan where household_id = $1 and status = 'activa' order by (end_date >= $2) desc, start_date desc limit 1`, [hid, today])).rows[0];
    if (!plan || plan.household_id !== hid) return { plan: null, items: [], cost: null, canEdit: await canEdit(c, hid, "shopping") };
    const editable = await canEdit(c, hid, "shopping");
    // Quien puede editar recalcula con lo individual vigente (lo autorizado por cada persona).
    if (editable) {
      await publishIndividualNeeds(c, userId, hid, plan.id, plan.start_date, plan.end_date);
      const v = (await hhVersion(c, plan.id, plan.current_version))!;
      await syncHouseholdShopping(c, userId, hid, plan.id, v.version, v.days, loadBook(), (await planCatalog()).foods);
    }
    const rows = (await c.query<HShopRow>("select * from app.household_shopping_item where plan_id = $1 order by category, name", [plan.id])).rows;
    const names = new Map((await c.query<{ user_id: string; display_name: string }>("select user_id, display_name from app.household_member where household_id = $1", [hid])).rows.map((r) => [r.user_id, r.display_name]));
    const pantry = await pantryRows(c, false, hid);
    const have = new Map<string, number>();
    for (const p of pantry) if (p.foodId && p.quantity && p.unit !== "unidad" && pantryState(p.expiresOn, today) !== "vencido") have.set(p.foodId, (have.get(p.foodId) ?? 0) + p.quantity);
    const items = rows.map((r) => {
      const needed = r.needed === null ? null : Number(r.needed);
      const basis = r.basis === "ml" ? "ml" : "g";
      const available = r.food_id && r.basis !== "unidad" ? (have.get(r.food_id) ?? 0) : null;
      const missing = needed != null && available != null ? Math.max(0, needed - available) : null;
      return {
        id: r.id,
        foodId: r.food_id,
        name: r.name,
        category: r.category,
        needed,
        computedText: needed === null || r.orphan ? null : r.units ? unitsText(r.units, needed, basis) : qtyText(needed, basis),
        qtyText: r.qty_text,
        buyText: r.buy_text,
        priceClp: r.price_clp,
        checked: r.checked,
        manual: r.manual,
        orphan: r.orphan,
        estimated: r.estimated,
        transferred: !!r.transferred_at,
        available,
        missing,
        availableText: available ? qtyText(available, basis) : null,
        missingText: missing != null && available ? (missing > 0 ? qtyText(missing, basis) : "nada") : null,
        version: r.version,
        updatedBy: r.updated_by ? (names.get(r.updated_by) ?? "Integrante") : null,
        updatedAt: r.updated_at.toISOString(),
      };
    });
    const per100 = pricePer100(await priceRows(c, hid));
    const est = estimateCost(
      items.filter((i) => !i.checked && !i.orphan && i.needed && !i.priceClp).map((i) => ({ foodId: i.foodId, name: i.name, grams: i.missing ?? i.needed ?? 0 })),
      per100,
    );
    const known = items.filter((i) => i.priceClp).reduce((a, i) => a + i.priceClp!, 0);
    const budget = (await c.query<{ period: "semanal" | "mensual"; amount_clp: number; version: number }>("select period, amount_clp, version from app.household_budget where household_id = $1", [hid])).rows[0] ?? null;
    const days = 1 + Math.round((Date.parse(plan.end_date) - Date.parse(plan.start_date)) / 86_400_000);
    const total = items.filter((i) => !i.orphan && i.needed).length;
    const withPrice = items.filter((i) => !i.orphan && i.needed && (i.priceClp || (i.foodId && per100[i.foodId]))).length;
    return {
      plan: { id: plan.id, start: plan.start_date, end: plan.end_date, version: plan.current_version },
      items,
      canEdit: editable,
      cost: {
        knownClp: known + est.knownClp,
        complete: est.complete && est.missing.length === 0,
        withoutPrice: est.missing,
        coveragePct: total ? Math.round((withPrice / total) * 100) : 0,
        budget: budget ? { period: budget.period, amountClp: budget.amount_clp, version: budget.version, forDaysClp: budgetForDays({ period: budget.period, amountClp: budget.amount_clp }, days) } : null,
        note: est.complete ? "Con los precios que ingresaron." : "Costo conocido con los precios que ingresaron; faltan precios, así que el total no es exacto.",
      },
    };
  });
}

export async function updateHouseholdShoppingItem(userId: string, id: string, v: unknown) {
  if (!isUuid(id)) throw new PlanError(404, "No encontramos ese producto.");
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (typeof x.version !== "number") throw new PlanError(422, "Falta la versión.");
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "shopping");
    const cur = (await c.query<HShopRow>("select * from app.household_shopping_item where id = $1 and household_id = $2 for update", [id, hid])).rows[0];
    if (!cur) throw new PlanError(404, "No encontramos ese producto.");
    if (cur.version !== x.version) throw new PlanError(409, "Otra persona cambió este producto. Revisa la lista actualizada.", { version: cur.version });
    const text = (k: string, max: number) => (x[k] === null ? null : typeof x[k] === "string" ? (x[k] as string).trim().slice(0, max) || null : undefined);
    const qty = text("qtyText", 40);
    const buy = text("buyText", 40);
    const price = x.priceClp === null ? null : typeof x.priceClp === "number" && Number.isInteger(x.priceClp) && x.priceClp > 0 && x.priceClp <= 10_000_000 ? x.priceClp : undefined;
    if (x.priceClp !== undefined && price === undefined) throw new PlanError(422, "El precio va en pesos, sin decimales.");
    const checked = typeof x.checked === "boolean" ? x.checked : undefined;
    await c.query(
      `update app.household_shopping_item set qty_text = $2, buy_text = $3, price_clp = $4, checked = $5, version = version + 1, updated_by = $6, updated_at = now() where id = $1`,
      [id, qty === undefined ? cur.qty_text : qty, buy === undefined ? cur.buy_text : buy, price === undefined ? cur.price_clp : price, checked ?? cur.checked, userId],
    );
    return { ok: true };
  });
}

export async function addHouseholdShoppingItem(userId: string, planId: string, v: unknown) {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const name = typeof x.name === "string" ? x.name.trim().slice(0, 80) : "";
  if (!name) throw new PlanError(422, "Escribe qué agregar.");
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "shopping");
    const p = await hhPlanRow(c, planId);
    if (!p || p.household_id !== hid) throw new PlanError(404, "No encontramos esa minuta del grupo.");
    const qty = typeof x.qtyText === "string" ? x.qtyText.trim().slice(0, 40) || null : null;
    await c.query(
      "insert into app.household_shopping_item (household_id, plan_id, name, category, manual, qty_text, plan_version, updated_by) values ($1, $2, $3, 'Otros', true, $4, $5, $6)",
      [hid, planId, name, qty, p.current_version, userId],
    );
    return { ok: true };
  });
}

export async function deleteHouseholdShoppingItem(userId: string, id: string) {
  if (!isUuid(id)) throw new PlanError(404, "No encontramos ese producto.");
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "shopping");
    const r = await c.query("delete from app.household_shopping_item where id = $1 and household_id = $2 and manual", [id, hid]);
    if (!r.rowCount) throw new PlanError(404, "Solo se pueden quitar productos agregados a mano.");
    return { ok: true };
  });
}

/** Pasa lo marcado como comprado a la despensa del grupo, una sola vez aunque dos personas lo pidan a la vez. */
export async function transferHouseholdShopping(userId: string, planId: string, today = localDate()) {
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "pantry");
    await requireEdit(c, hid, "shopping");
    const rows = (
      await c.query<HShopRow>(
        "update app.household_shopping_item set transferred_at = now(), version = version + 1, updated_by = $3 where plan_id = $1 and household_id = $2 and checked and transferred_at is null returning *",
        [planId, hid, userId],
      )
    ).rows;
    let n = 0;
    for (const r of rows) {
      const qty = r.needed && !r.orphan ? Number(r.needed) : null;
      const ins = await c.query<{ id: string }>(
        `insert into app.pantry_item (user_id, household_id, food_id, name, quantity, unit, added_on, source, updated_by)
         values ($1, $2, $3, $4, $5, $6, $7, 'compras', $1) returning id`,
        [userId, hid, r.food_id, r.name, qty, r.basis === "ml" ? "ml" : r.basis === "unidad" ? "unidad" : "g", today],
      );
      if (qty) await c.query("insert into app.pantry_movement (pantry_item_id, household_id, user_id, delta, reason) values ($1, $2, $3, $4, 'compra')", [ins.rows[0].id, hid, userId, qty]);
      n++;
    }
    return { transferred: n };
  });
}

// ---------- Despensa del grupo ----------

export async function getHouseholdPantry(userId: string) {
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    const items = await pantryRows(c, true, hid);
    const moves = (
      await c.query<{ pantry_item_id: string; delta: string; reason: string; at: Date; user_id: string | null }>(
        "select pantry_item_id, delta, reason, at, user_id from app.pantry_movement where household_id = $1 order by at desc limit 100",
        [hid],
      )
    ).rows;
    const names = new Map((await c.query<{ user_id: string; display_name: string }>("select user_id, display_name from app.household_member where household_id = $1", [hid])).rows.map((r) => [r.user_id, r.display_name]));
    return {
      items,
      movements: moves.map((m) => ({ itemId: m.pantry_item_id, delta: Number(m.delta), reason: m.reason, at: m.at.toISOString(), by: m.user_id ? (names.get(m.user_id) ?? "Integrante") : null })),
      canEdit: await canEdit(c, hid, "pantry"),
    };
  });
}

/** Compartir un alimento de la despensa personal con el grupo (o devolverlo a la personal). */
export async function shareHouseholdPantry(userId: string, v: unknown) {
  const x = (v && typeof v === "object" ? v : {}) as { id?: unknown; to?: unknown };
  if (!isUuid(x.id) || (x.to !== "grupo" && x.to !== "personal")) throw new PlanError(422, "Solicitud inválida.");
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "pantry");
    const where = x.to === "grupo" ? "household_id is null" : "household_id = $2";
    const cur = (await c.query(`select * from app.pantry_item where id = $1 and ${where} for update`, x.to === "grupo" ? [x.id] : [x.id, hid])).rows[0];
    if (!cur) throw new PlanError(404, "No encontramos ese alimento.");
    const ins = await c.query<{ id: string }>(
      `insert into app.pantry_item (user_id, household_id, food_id, name, quantity, unit, added_on, expires_on, status, location, source, updated_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $1) returning id`,
      [userId, x.to === "grupo" ? hid : null, cur.food_id, cur.name, cur.quantity, cur.unit, cur.added_on, cur.expires_on, cur.status, cur.location, cur.source],
    );
    await c.query("delete from app.pantry_item where id = $1", [x.id]);
    return { id: ins.rows[0].id };
  });
}

export async function addHouseholdPantryItem(userId: string, v: unknown, today = localDate()) {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const name = typeof x.name === "string" ? x.name.trim().slice(0, 80) : "";
  const foodId = typeof x.foodId === "string" && /^[a-z0-9_]{1,64}$/.test(x.foodId) ? x.foodId : null;
  if (!name) throw new PlanError(422, "Escribe el alimento.");
  const quantity = x.quantity == null ? null : typeof x.quantity === "number" && x.quantity > 0 && x.quantity <= 100000 ? Math.round(x.quantity * 10) / 10 : undefined;
  if (quantity === undefined) throw new PlanError(422, "Revisa la cantidad.");
  const unit = x.unit === "ml" || x.unit === "unidad" ? x.unit : "g";
  const expires = typeof x.expiresOn === "string" && isIsoDate(x.expiresOn) ? x.expiresOn : null;
  const location = x.location === "refrigerador" || x.location === "congelador" || x.location === "despensa" ? x.location : null;
  const key = typeof x.idempotencyKey === "string" && KEY.test(x.idempotencyKey) ? x.idempotencyKey : null;
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "pantry");
    if (key) {
      const f = await c.query<{ id: string }>("select id from app.pantry_item where user_id = $1 and idempotency_key = $2", [userId, key]);
      if (f.rows[0]) return { id: f.rows[0].id, duplicate: true };
    }
    const r = await c.query<{ id: string }>(
      `insert into app.pantry_item (user_id, household_id, food_id, name, quantity, unit, added_on, expires_on, location, source, idempotency_key, updated_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $1) returning id`,
      [userId, hid, foodId, name, quantity, unit, today, expires, location, foodId ? "catalogo" : "manual", key],
    );
    if (quantity) await c.query("insert into app.pantry_movement (pantry_item_id, household_id, user_id, delta, reason) values ($1, $2, $3, $4, 'compra')", [r.rows[0].id, hid, userId, quantity]);
    return { id: r.rows[0].id, duplicate: false };
  });
}

/** Movimiento confirmado (consumo, preparación, ajuste o descarte). Nunca deja cantidades negativas ni descuenta dos veces. */
export async function moveHouseholdPantry(userId: string, id: string, v: unknown) {
  if (!isUuid(id)) throw new PlanError(404, "No encontramos ese alimento.");
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const reason = (["consumo", "preparacion", "ajuste", "descarte"] as const).find((r) => r === x.reason);
  const amount = typeof x.amount === "number" && x.amount > 0 && x.amount <= 100000 ? Math.round(x.amount * 10) / 10 : null;
  const key = typeof x.idempotencyKey === "string" && KEY.test(x.idempotencyKey) ? x.idempotencyKey : null;
  if (!reason || !key || (reason !== "descarte" && !amount)) throw new PlanError(422, "Indica cuánto se usó.");
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "pantry");
    const cur = (await c.query<{ quantity: string | null; version: number; status: string }>("select quantity, version, status from app.pantry_item where id = $1 and household_id = $2 for update", [id, hid])).rows[0];
    if (!cur) throw new PlanError(404, "No encontramos ese alimento.");
    const dup = await c.query("select 1 from app.pantry_movement where pantry_item_id = $1 and idempotency_key = $2", [id, key]);
    if (dup.rowCount) return { duplicate: true };
    if (typeof x.version === "number" && x.version !== cur.version) throw new PlanError(409, "Otra persona cambió este alimento. Revisa la cantidad actual.", { version: cur.version });
    const q = cur.quantity === null ? null : Number(cur.quantity);
    if (reason === "descarte") {
      await c.query("update app.pantry_item set status = 'descartado', version = version + 1, updated_by = $2, updated_at = now() where id = $1", [id, userId]);
      await c.query("insert into app.pantry_movement (pantry_item_id, household_id, user_id, delta, reason, idempotency_key) values ($1, $2, $3, $4, 'descarte', $5)", [id, hid, userId, -(q ?? 1), key]);
      return { duplicate: false, quantity: 0 };
    }
    if (q !== null && amount! > q) throw new PlanError(409, `No alcanza: quedan ${q} en la despensa.`, { quantity: q });
    const left = q === null ? null : Math.round((q - amount!) * 10) / 10;
    await c.query(
      `update app.pantry_item set quantity = $2, status = $3, version = version + 1, updated_by = $4, updated_at = now() where id = $1`,
      [id, left && left > 0 ? left : q === null ? null : null, left !== null && left <= 0 ? "usado" : cur.status, userId],
    );
    await c.query("insert into app.pantry_movement (pantry_item_id, household_id, user_id, delta, reason, idempotency_key) values ($1, $2, $3, $4, $5, $6)", [id, hid, userId, -amount!, reason, key]);
    return { duplicate: false, quantity: left };
  });
}

export async function deleteHouseholdPantryItem(userId: string, id: string) {
  if (!isUuid(id)) throw new PlanError(404, "No encontramos ese alimento.");
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "pantry");
    const r = await c.query("delete from app.pantry_item where id = $1 and household_id = $2", [id, hid]);
    if (!r.rowCount) throw new PlanError(404, "No encontramos ese alimento.");
    return { ok: true };
  });
}

// ---------- Presupuesto del grupo ----------

export async function putHouseholdBudget(userId: string, v: unknown) {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "shopping");
    if (x.amountClp === null) {
      await c.query("delete from app.household_budget where household_id = $1", [hid]);
      return { budget: null };
    }
    const period = x.period === "mensual" ? "mensual" : x.period === "semanal" ? "semanal" : null;
    const amount = typeof x.amountClp === "number" && Number.isInteger(x.amountClp) && x.amountClp > 0 && x.amountClp <= 100_000_000 ? x.amountClp : null;
    if (!period || !amount) throw new PlanError(422, "Indica un monto en pesos (sin decimales) y si es semanal o mensual.");
    const cur = (await c.query<{ version: number }>("select version from app.household_budget where household_id = $1 for update", [hid])).rows[0];
    if (cur && x.version !== cur.version) throw new PlanError(409, "Otra persona cambió el presupuesto. Revisa el monto actual.");
    if (cur) await c.query("update app.household_budget set period = $2, amount_clp = $3, version = version + 1, updated_by = $4, updated_at = now() where household_id = $1", [hid, period, amount, userId]);
    else await c.query("insert into app.household_budget (household_id, period, amount_clp, updated_by) values ($1, $2, $3, $4)", [hid, period, amount, userId]);
    return { budget: { period, amountClp: amount, version: (cur?.version ?? 0) + 1 } };
  });
}

export async function addHouseholdPrice(userId: string, v: unknown, today = localDate()) {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const name = typeof x.name === "string" ? x.name.trim().slice(0, 80) : "";
  const foodId = typeof x.foodId === "string" && /^[a-z0-9_]{1,64}$/.test(x.foodId) ? x.foodId : null;
  const price = typeof x.priceClp === "number" && Number.isInteger(x.priceClp) && x.priceClp > 0 && x.priceClp <= 10_000_000 ? x.priceClp : null;
  const grams = typeof x.grams === "number" && x.grams > 0 && x.grams <= 100000 ? x.grams : null;
  if (!name || !price) throw new PlanError(422, "Indica el producto y el precio en pesos (sin decimales).");
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    await requireEdit(c, hid, "shopping");
    const store = typeof x.store === "string" ? x.store.trim().slice(0, 60) || null : null;
    const r = await c.query<{ id: string }>(
      "insert into app.food_price (user_id, household_id, food_id, name, price_clp, grams, observed_on, store) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id",
      [userId, hid, foodId, name, price, grams, today, store],
    );
    return { id: r.rows[0].id };
  });
}

// ---------- Meal prep del grupo ----------

export async function householdMealPrep(userId: string, planId: string, v: unknown) {
  const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    const p = await hhPlanRow(c, planId);
    if (!p || p.household_id !== hid) throw new PlanError(404, "No encontramos esa minuta del grupo.");
    const view = (await viewHouseholdPlan(c, userId, planId))!;
    const v0 = (await hhVersion(c, planId, p.current_version))!;
    const { foods } = await planCatalog();
    const book = loadBook();
    const dates = v0.days.map((d) => d.date);
    const cookDays = Array.isArray(x.cookDays) ? (x.cookDays as unknown[]).filter((d): d is string => typeof d === "string" && dates.includes(d)).slice(0, 7) : [];
    const opts: PrepOptions = {
      cookDays: cookDays.length ? cookDays : [dates[0], ...(dates[3] ? [dates[3]] : [])],
      minutes: typeof x.minutes === "number" && x.minutes >= 30 && x.minutes <= 360 ? x.minutes : 120,
      maxPreps: typeof x.maxPreps === "number" && x.maxPreps >= 1 && x.maxPreps <= 8 ? x.maxPreps : 4,
      freeze: x.freeze !== false,
      daily: x.daily === true,
    };
    const prep = planMealPrep(asPlanDays(v0.days, foods), book, foods, opts);
    // Reparto: quién come cada preparación y cuándo (nombres siempre; cantidades solo si se pueden mostrar).
    const distribution = view.days.flatMap((d) =>
      d.meals
        .filter((m) => m.mode !== "afuera" && m.recipeId)
        .map((m) => ({
          date: d.date,
          label: m.label,
          title: m.title,
          servings: m.servings,
          people: m.participantNames,
          mine: m.mine ? m.mine.items.map((i) => `${i.name} ${i.grams} ${i.basis}`) : null,
          others: m.others.map((o) => ({ name: o.name, items: o.items.map((i) => `${i.name} ${i.grams} ${i.basis}`) })),
          hidden: m.hiddenPortions,
        })),
    );
    return { prep, distribution, options: opts, plan: { id: p.id, version: p.current_version, start: p.start_date, end: p.end_date } };
  });
}

export { addDays };

// ---------- PDF del grupo ----------

/** Datos para los PDF del grupo: cantidades totales, porciones solo de quien autorizó mostrarlas, sin kcal ni objetivos. */
export async function householdPdfData(userId: string, planId: string) {
  const view = await getHouseholdPlan(userId, planId);
  const shopping = await getHouseholdShopping(userId, planId);
  return asUser(userId, async (c) => {
    const hid = await requireHousehold(c);
    const group = (await c.query<{ name: string }>("select name from app.household where id = $1", [hid])).rows[0].name;
    const { foods } = await planCatalog();
    const book = loadBook();
    const v = (await hhVersion(c, planId, view.shownVersion))!;
    const base = asPlanDays(v.days, foods);
    const days = base.map((d) => {
      const vd = view.days.find((x) => x.date === d.date)!;
      const meals = d.meals.map((m) => {
        const mv = vd.meals.find((x) => x.key === `${d.date}|${m.slot}`)!;
        const lines: string[] = [];
        lines.push(`Para ${mv.servings} ${mv.servings === 1 ? "persona" : "personas"}: ${mv.participantNames.join(", ")}.`);
        if (mv.mine) lines.push(`Tu porción: ${mv.mine.items.map((i) => `${i.name} ${i.grams} ${i.basis}`).join(", ")}.`);
        for (const o of mv.others) lines.push(`${o.name}: ${o.items.map((i) => `${i.name} ${i.grams} ${i.basis}`).join(", ")}.`);
        if (mv.hiddenPortions) lines.push(`${mv.hiddenPortions} ${mv.hiddenPortions === 1 ? "porción privada" : "porciones privadas"} (cada persona la ve en su cuenta).`);
        for (const x of mv.variantsView) lines.push(`Variante para ${x.name}: ${x.text} (servir aparte).`);
        if (mv.mode === "separada") lines.push(`Preparaciones separadas: ${mv.separate.map((s) => s.title).join(" / ")}.`);
        return { ...m, note: lines.join(" ") };
      });
      return { ...d, meals };
    });
    void book;
    const plan = {
      id: view.id,
      period: view.period,
      start: view.start,
      end: view.end,
      version: view.version,
      status: view.status,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      shownVersion: view.shownVersion,
      days: days.map((d) => ({ ...d, refs: [] as string[] })),
      totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null, days: days.length, okDays: days.length },
      inputs: {},
      catalogVersion: v.catalog_version,
      recipesVersion: v.recipes_version,
      versions: [],
    };
    const items = shopping.items.map((i) => ({
      id: i.id,
      foodId: i.foodId,
      name: i.name,
      category: i.category,
      needed: i.needed,
      units: null,
      unitLabel: null,
      basis: "g" as const,
      estimated: i.estimated,
      qtyText: i.qtyText,
      computedText: i.computedText,
      checked: i.checked,
      atHome: false,
      manual: i.manual,
      orphan: i.orphan,
      version: i.version,
      buyText: i.buyText,
      priceClp: i.priceClp,
      transferred: i.transferred,
      available: i.available,
      missing: i.missing,
      availableText: i.availableText,
      missingText: i.missingText,
    }));
    return { plan, group, shopping: items, foods };
  });
}
