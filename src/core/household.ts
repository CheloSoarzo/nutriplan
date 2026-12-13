// Motor de porciones del grupo (fase C4.2): «Una cocina, distintos objetivos».
// Reutiliza el motor individual (candidatesFor, recipeProblem, mealFromRecipe, fitDay, targetForDay, shareOf,
// foodAlternatives): no hay un segundo motor nutricional.
// Reglas:
// - Una receta compartida debe ser compatible con TODAS las personas que participan (alergias, intolerancias,
//   patrones, equipamiento de la casa, tiempo). Nunca se ignora una alergia para lograr una comida común.
// - Si no hay receta común: base compartida con un ingrediente individual (mismo grupo de intercambio, compatible
//   para esa persona) o, si tampoco, preparaciones separadas. Si alguien no tiene ninguna opción segura, se informa.
// - La porción de cada persona sale de SU objetivo del día y del reparto de energía entre SUS comidas, con los topes
//   de porción del motor individual. No hay multiplicador fijo.
// - Las cantidades totales para cocinar son la suma de las porciones.
// - Determinista: misma entrada y semilla → mismo resultado.
import type { DayType, Macros } from "./nutrition";
import { dayTypeFor, type Training } from "./day-type";
import { NO_RULES, isRecommendable, type FoodRules } from "./restrictions";
import type { Lifestyle } from "./lifestyle";
import {
  DEFAULT_TIMES,
  MEAL_PRESETS,
  SLOT_LABEL,
  candidatesFor,
  fitDay,
  foodAlternatives,
  isFun,
  itemOf,
  mealFromRecipe,
  recipeCost,
  rng,
  shareOf,
  targetForDay,
  totalsOf,
  weekdayOf,
  type Catalog,
  type Context,
  type Moment,
  type PlanItem,
  type PlanMeal,
  type PlanOptions,
  type Recipe,
  type RecipeBook,
} from "./planner";

/** Lo mínimo que el servidor sabe de cada persona para planificar (lo publica ella con su consentimiento). */
export type MemberProfile = {
  plannable: boolean;
  targets?: Record<DayType, Macros>;
  blocked: string[];
  warnings: string[];
  avoided: string[];
  liked: string[];
  unrecognized: boolean;
  equipment: string[];
  cookMinutes: number | null;
  slots?: Moment[];
  trainings: { date: string; sport: string; durationMin: number; time?: string }[];
};
export type Member = { id: string; name: string; profile: MemberProfile | null };

export type ShareMode = "compartida" | "base_compartida" | "separada" | "afuera" | "sin_opcion";
export type Variant = { userId: string; from: string; to: string; fromName: string; toName: string };

/** Comida del grupo (lo que ve todo el grupo: sin porciones por persona). */
export type SharedMeal = {
  key: string;
  date: string;
  slot: Moment;
  label: string;
  time: string;
  mode: ShareMode;
  participants: string[];
  /** Personas que se pidió incluir pero no pueden recibir esta comida (sin opción segura o sin porciones automáticas). */
  excluded: string[];
  recipeId: string | null;
  title: string;
  minutes: number | null;
  activeMinutes: number | null;
  equipment: string[];
  instructions: string[];
  safety: string[];
  portable: boolean;
  /** Variantes individuales (base compartida): quién recibe otro ingrediente. */
  variants: Variant[];
  /** Preparaciones separadas (cuando no hay base común). */
  separate: { userId: string; recipeId: string; title: string }[];
  /** Cantidades totales para cocinar (suma de las porciones), en peso comestible. */
  totals: PlanItem[];
  servings: number;
  locked: boolean;
  fun?: boolean;
  eatOut?: { place: string };
  notice?: string;
};
export type SharedDay = { date: string; weekday: string; meals: SharedMeal[]; notices: string[] };

/** Porción de una persona en una comida del grupo. */
export type Portion = PlanMeal & { key: string; householdMode: ShareMode; servingOf: string | null };

export type SharingInput = {
  dates: string[];
  /** Momentos compartidos por día: fecha → momento → personas que participan. */
  sharing: Record<string, Partial<Record<Moment, string[]>>>;
  times?: Partial<Record<Moment, string>>;
  members: Member[];
  options: Pick<PlanOptions, "variety" | "share" | "budget" | "pantry" | "prices" | "reuse"> & { seed: string; cookMinutes?: number | null };
  /** Comidas que se conservan (bloqueadas): clave «fecha|momento». */
  locked?: Record<string, { meal: SharedMeal; portions: Record<string, Portion> }>;
  /** Forzar receta en una comida (cambio de plato, Momento FUN): clave → id de receta. */
  force?: Record<string, string>;
  /** Comer afuera: clave → lugar (no se cocina ni se compra). */
  eatOut?: Record<string, string>;
  /** Porción ajustada por la propia persona: clave → persona → factor. */
  portionFactor?: Record<string, Record<string, number>>;
  /** Ingrediente cambiado (acompañamiento): clave → { de, a, persona o «todos» }. */
  swapFood?: Record<string, { from: string; to: string; userId: string | "todos" }>;
  history?: string[];
};

export type SharingResult = {
  days: SharedDay[];
  portions: Record<string, Record<string, Portion>>;
  problems: string[];
  /** Avisos de privacidad o de planificación sin decir de quién son las restricciones. */
  notices: string[];
};

export function rulesOf(p: MemberProfile): FoodRules {
  const mark = (ids: string[], why: string) => Object.fromEntries(ids.map((id) => [id, why]));
  return {
    ...NO_RULES,
    blocked: mark(p.blocked, "no compatible con una persona del grupo"),
    warnings: mark(p.warnings, "información de alérgenos incompleta"),
    avoided: mark(p.avoided, "no le gusta"),
    liked: mark(p.liked, "le gusta"),
    unrecognized: p.unrecognized ? ["(término no reconocido)"] : [],
    summary: [],
  };
}

export function slotsOf(p: MemberProfile): Moment[] {
  return p.slots?.length ? p.slots : MEAL_PRESETS["4"];
}

/** Equipamiento de la casa: la unión de lo que declaró cada persona (si nadie declaró, no se restringe). */
export function houseLifestyle(members: Member[]): Lifestyle {
  const eq = new Set<string>();
  for (const m of members) for (const e of m.profile?.equipment ?? []) eq.add(e);
  return eq.size ? ({ equipment: [...eq] } as Lifestyle) : {};
}

function ctxFor(p: MemberProfile, book: RecipeBook, foods: Catalog, life: Lifestyle, options: SharingInput["options"], cookMinutes: number | null, allowFun: boolean): Context {
  return {
    book,
    foods,
    rules: rulesOf(p),
    lifestyle: life,
    options: { variety: options.variety, share: options.share, cookMinutes, include: [], seed: options.seed, allowFun, ...(options.pantry ? { pantry: options.pantry } : {}) },
  };
}

/** Fracción de la energía del día que corresponde a este momento para ESA persona (reparto del motor individual). */
export function slotFraction(p: MemberProfile, slot: Moment, share: PlanOptions["share"]): number {
  const SH = shareOf({ share });
  const mine = new Set<Moment>(slotsOf(p));
  mine.add(slot);
  const sum = [...mine].reduce((a, s) => a + SH[s], 0) || 1;
  return SH[slot] / sum;
}

/** Objetivo de la persona para ese día (con sus entrenamientos solo si los compartió). */
export function dayTargetOf(p: MemberProfile, date: string): Macros {
  const ofDay = p.trainings
    .filter((t) => t.date === date)
    .map((t, i) => ({ id: `g${i}`, date: t.date, sport: t.sport, time: t.time ?? "07:00", durationMin: t.durationMin, done: false }) as Training);
  return targetForDay(dayTypeFor(ofDay), ofDay, p.targets!);
}

const scaleMacros = (m: Macros, f: number): Macros => ({ kcal: m.kcal * f, protein: m.protein * f, carbs: m.carbs * f, fat: m.fat * f });

/** Porción de una receta para una persona: su objetivo de esa comida, ajustado con el motor (topes incluidos). */
export function portionFor(
  r: Recipe,
  p: MemberProfile,
  date: string,
  slot: Moment,
  time: string,
  foods: Catalog,
  share: PlanOptions["share"],
  extraFactor = 1,
  replace?: { from: string; to: string; grams?: number },
): PlanMeal {
  const target = scaleMacros(dayTargetOf(p, date), slotFraction(p, slot, share));
  const raw = r.ingredientes.reduce((a, i) => a + (foods.get(i.id)?.per100.kcal ?? 0) * (i.g / 100), 0);
  const factor = Math.min(1.6, Math.max(0.6, raw ? target.kcal / raw : 1));
  let meal = mealFromRecipe(r, slot, time, 0, foods, factor);
  if (replace) {
    const items = meal.items.map((it) => {
      if (it.foodId !== replace.from) return it;
      const f = foods.get(replace.to);
      return f ? itemOf(f, replace.grams ?? it.grams) : it;
    });
    meal = { ...meal, items, totals: totalsOf(items) };
  }
  meal = fitDay([meal], target, foods)[0];
  if (extraFactor !== 1) {
    const k = Math.min(1.5, Math.max(0.5, extraFactor));
    const items = meal.items.map((it) => {
      const f = foods.get(it.foodId);
      return f ? itemOf(f, Math.max(1, Math.round(it.grams * k))) : it;
    });
    meal = { ...meal, items, totals: totalsOf(items) };
  }
  return meal;
}

export function sumItems(meals: PlanMeal[], foods: Catalog): PlanItem[] {
  const by = new Map<string, number>();
  for (const m of meals) for (const it of m.items) by.set(it.foodId, (by.get(it.foodId) ?? 0) + it.grams);
  const out: PlanItem[] = [];
  for (const [id, g] of by) {
    const f = foods.get(id);
    if (f) out.push(itemOf(f, Math.round(g)));
  }
  return out;
}

function scoreShared(r: Recipe, profiles: MemberProfile[], rand: () => number, used: Map<string, number>, dayIdx: number, opts: SharingInput["options"], foods: Catalog): number {
  let s = rand() * 2;
  for (const p of profiles) {
    for (const i of r.ingredientes) {
      if (p.liked.includes(i.id)) s += 1.2;
      if (p.avoided.includes(i.id)) s -= 3;
    }
  }
  const last = used.get(r.id);
  if (last !== undefined) s -= Math.max(0, 6 - (dayIdx - last)) * (opts.variety === "poca" ? 0.6 : opts.variety === "mucha" ? 2 : 1.2);
  if (opts.pantry?.length) s += r.ingredientes.filter((i) => opts.pantry!.includes(i.id)).length * 0.8;
  if (opts.budget === "bajo") {
    const c = recipeCost(r, foods, opts.prices);
    s += r.costo === "bajo" ? 2 : r.costo === "alto" ? -3 : 0;
    if (c !== null) s -= c / 1500;
  }
  return s;
}

/** Ingredientes de la receta que una persona no puede comer. */
function conflicts(r: Recipe, rules: FoodRules): string[] {
  return r.ingredientes.filter((i) => !isRecommendable(i.id, rules)).map((i) => i.id);
}

export function planShared(input: SharingInput, book: RecipeBook, foods: Catalog): SharingResult {
  const problems: string[] = [];
  const notices = new Set<string>();
  const byId = new Map(input.members.map((m) => [m.id, m]));
  const life = houseLifestyle(input.members);
  const used = new Map<string, number>();
  (input.history ?? []).forEach((id) => used.set(id, -1));
  const portions: Record<string, Record<string, Portion>> = {};
  const days: SharedDay[] = [];
  for (const m of input.members) if (m.profile?.unrecognized) notices.add("Alguien del grupo tiene una alergia que no reconocemos: revisen las etiquetas de lo que compren.");

  input.dates.forEach((date, dayIdx) => {
    const dayNotices: string[] = [];
    const meals: SharedMeal[] = [];
    const todayIds = new Set<string>();
    const conf = input.sharing[date] ?? {};
    const moments = (Object.keys(conf) as Moment[]).filter((s) => (conf[s] ?? []).length).sort((a, b) => (input.times?.[a] ?? DEFAULT_TIMES[a]).localeCompare(input.times?.[b] ?? DEFAULT_TIMES[b]));
    for (const slot of moments) {
      const key = `${date}|${slot}`;
      const time = input.times?.[slot] ?? DEFAULT_TIMES[slot];
      const lock = input.locked?.[key];
      if (lock) {
        meals.push({ ...lock.meal, locked: true });
        if (lock.meal.recipeId) todayIds.add(lock.meal.recipeId);
        for (const [uid, p] of Object.entries(lock.portions)) (portions[uid] ??= {})[key] = p;
        continue;
      }
      const asked = [...new Set(conf[slot] ?? [])].filter((id) => byId.has(id));
      const ok = asked.filter((id) => byId.get(id)!.profile?.plannable && byId.get(id)!.profile?.targets);
      const excluded = asked.filter((id) => !ok.includes(id));
      for (const id of excluded) dayNotices.push(`${byId.get(id)!.name} no recibe porciones automáticas en el grupo: su comida sigue siendo individual.`);
      const base: Omit<SharedMeal, "mode" | "recipeId" | "title" | "minutes" | "activeMinutes" | "equipment" | "instructions" | "safety" | "portable" | "totals" | "servings"> = {
        key,
        date,
        slot,
        label: SLOT_LABEL[slot],
        time,
        participants: ok,
        excluded,
        variants: [],
        separate: [],
        locked: false,
      };
      if (!ok.length) continue;
      if (input.eatOut?.[key]) {
        meals.push({ ...base, mode: "afuera", recipeId: null, title: `Afuera: ${input.eatOut[key]}`, minutes: null, activeMinutes: null, equipment: [], instructions: [], safety: [], portable: false, totals: [], servings: ok.length, eatOut: { place: input.eatOut[key] }, notice: "Cada persona registra en su diario lo que comió; no se compra nada para esta comida." });
        continue;
      }
      const profiles = ok.map((id) => byId.get(id)!.profile!);
      const cookMinutes = input.options.cookMinutes ?? profiles.reduce<number | null>((a, p) => (p.cookMinutes === null ? a : a === null ? p.cookMinutes : Math.min(a, p.cookMinutes)), null);
      const forced = input.force?.[key] ? book.recetas.find((r) => r.id === input.force![key]) : undefined;
      const allowFun = !!forced && isFun(forced);
      const ctxs = profiles.map((p) => ctxFor(p, book, foods, life, input.options, cookMinutes, allowFun));
      const rand = rng(`${input.options.seed}|${key}`);
      const candidateSets = ctxs.map((c) => new Set(candidatesFor(slot, c).map((r) => r.id)));
      let chosen: Recipe | null = null;
      const variants: Variant[] = [];
      let mode: ShareMode = "compartida";
      if (forced) {
        // Un plato elegido (cambio o FUN) también debe ser seguro para todas las personas que participan.
        const bad = ctxs.map((c, i) => ({ i, list: conflicts(forced, c.rules) })).filter((x) => x.list.length);
        if (!bad.length && ctxs.every((c) => !recipeIssue(forced, c))) chosen = forced;
        else problems.push(`«${forced.nombre}» no es compatible con todas las personas de ${SLOT_LABEL[slot].toLowerCase()} del ${date}. Elige otra opción o excluye a alguien de esa comida.`);
      }
      if (!chosen && !forced) {
        const common = book.recetas.filter((r) => candidateSets.every((s) => s.has(r.id)) && !todayIds.has(r.id));
        if (common.length) chosen = common.map((r) => ({ r, s: scoreShared(r, profiles, rand, used, dayIdx, input.options, foods) })).sort((a, b) => b.s - a.s)[0].r;
      }
      if (!chosen && !forced) {
        // Base compartida: receta que sirve a la mayoría; quien no puede comer UN ingrediente recibe un reemplazo.
        const pool = book.recetas.filter((r) => r.momentos.includes(slot) && !isFun(r) && !todayIds.has(r.id) && ctxs.every((c) => !recipeIssue(r, c, true)));
        const scored = pool.map((r) => ({ r, s: scoreShared(r, profiles, rand, used, dayIdx, input.options, foods) })).sort((a, b) => b.s - a.s);
        for (const { r } of scored) {
          const vs: Variant[] = [];
          let fine = true;
          ctxs.forEach((c, i) => {
            if (!fine) return;
            const bad = conflicts(r, c.rules);
            if (!bad.length) return;
            if (bad.length > 1) return void (fine = false);
            const ing = r.ingredientes.find((x) => x.id === bad[0])!;
            const alt = foodAlternatives(itemOf(foods.get(ing.id)!, ing.g), c, 3).find((o) => !o.note);
            if (!alt) return void (fine = false);
            vs.push({ userId: ok[i], from: ing.id, to: alt.foodId, fromName: foods.get(ing.id)!.name, toName: alt.name });
          });
          if (fine && vs.length < ok.length) {
            chosen = r;
            variants.push(...vs);
            mode = "base_compartida";
            break;
          }
        }
      }
      if (!chosen) {
        if (forced) continue; // ya explicado
        // Preparaciones separadas: cada persona con su mejor opción segura.
        const separate: SharedMeal["separate"] = [];
        const sepPortions: [string, PlanMeal, Recipe][] = [];
        ok.forEach((uid, i) => {
          const list = candidatesFor(slot, ctxs[i]).filter((r) => !todayIds.has(r.id));
          if (!list.length) return;
          const r = list.map((x) => ({ r: x, s: scoreShared(x, [profiles[i]], rand, used, dayIdx, input.options, foods) })).sort((a, b) => b.s - a.s)[0].r;
          separate.push({ userId: uid, recipeId: r.id, title: r.nombre });
          sepPortions.push([uid, portionFor(r, profiles[i], date, slot, time, foods, input.options.share), r]);
        });
        const none = ok.filter((uid) => !separate.some((s) => s.userId === uid));
        if (none.length) problems.push(`No encontramos una opción segura de ${SLOT_LABEL[slot].toLowerCase()} el ${date} para ${none.map((u) => byId.get(u)!.name).join(" y ")}. Esa comida queda individual.`);
        if (!separate.length) continue;
        const meal: SharedMeal = {
          ...base,
          participants: separate.map((s) => s.userId),
          excluded: [...excluded, ...none],
          mode: "separada",
          recipeId: null,
          title: separate.map((s) => s.title).filter((t, i, a) => a.indexOf(t) === i).join(" · "),
          minutes: Math.max(...sepPortions.map(([, , r]) => r.tiempo)),
          activeMinutes: sepPortions.reduce((a, [, , r]) => a + r.activo, 0),
          equipment: [...new Set(sepPortions.flatMap(([, , r]) => r.equipo))],
          instructions: [],
          safety: [],
          portable: false,
          separate,
          totals: sumItems(sepPortions.map(([, m]) => m), foods),
          servings: separate.length,
          notice: "No hay una preparación compatible con todas las personas: cada una tiene la suya. Cocinen y sirvan por separado (una cocina compartida no elimina el riesgo de contaminación cruzada).",
        };
        meals.push(meal);
        for (const [uid, m, r] of sepPortions) {
          (portions[uid] ??= {})[key] = { ...m, key, householdMode: "separada", servingOf: r.id };
          todayIds.add(r.id);
        }
        continue;
      }
      todayIds.add(chosen.id);
      used.set(chosen.id, dayIdx);
      const swap = input.swapFood?.[key];
      const mealPortions: [string, PlanMeal][] = ok.map((uid, i) => {
        const v = variants.find((x) => x.userId === uid);
        const own = swap && (swap.userId === "todos" || swap.userId === uid) && isRecommendable(swap.to, ctxs[i].rules) ? swap : null;
        const replace = v ? { from: v.from, to: v.to } : own ? { from: own.from, to: own.to } : undefined;
        const factor = input.portionFactor?.[key]?.[uid] ?? 1;
        return [uid, portionFor(chosen!, profiles[i], date, slot, time, foods, input.options.share, factor, replace)];
      });
      if (swap) for (const [uid] of mealPortions) {
        const i = ok.indexOf(uid);
        if ((swap.userId === "todos" || swap.userId === uid) && !isRecommendable(swap.to, ctxs[i].rules))
          problems.push(`El cambio de ingrediente no es compatible con una persona de ${SLOT_LABEL[slot].toLowerCase()}: se mantuvo el original para ella.`);
      }
      const meal: SharedMeal = {
        ...base,
        mode,
        recipeId: chosen.id,
        title: chosen.nombre,
        minutes: chosen.tiempo,
        activeMinutes: chosen.activo,
        equipment: chosen.equipo,
        instructions: chosen.instrucciones,
        safety: chosen.seguridad ?? [],
        portable: chosen.llevar,
        variants,
        totals: sumItems(mealPortions.map(([, m]) => m), foods),
        servings: ok.length,
        ...(isFun(chosen) ? { fun: true } : {}),
        ...(mode === "base_compartida"
          ? { notice: "Base compartida con un ingrediente distinto para alguien: preparen y sirvan esa porción aparte (una cocina compartida no elimina el riesgo de contaminación cruzada)." }
          : {}),
      };
      meals.push(meal);
      for (const [uid, m] of mealPortions) (portions[uid] ??= {})[key] = { ...m, key, householdMode: mode, servingOf: chosen.id, ...(isFun(chosen) ? { fun: true } : {}), title: chosen.nombre };
    }
    days.push({ date, weekday: weekdayOf(date), meals, notices: [...new Set(dayNotices)] });
  });
  return { days, portions, problems, notices: [...notices] };
}

/** Problema de receta para una persona (sin contar alérgenos si ignoreFoods: para buscar bases compartidas). */
function recipeIssue(r: Recipe, c: Context, ignoreFoods = false): string | null {
  if (!r.ingredientes.every((i) => c.foods.get(i.id)?.usable)) return "catálogo";
  const eq = c.lifestyle.equipment;
  if (eq?.length && !r.equipo.every((e) => eq.includes(e as never))) return "equipo";
  const limit = c.options.cookMinutes;
  if (limit !== null && limit !== undefined) {
    if (limit === 0 && (r.activo > 10 || r.equipo.some((e) => e === "horno" || e === "cocina_gas" || e === "air_fryer"))) return "cocinar";
    if (limit > 0 && r.activo > limit) return "tiempo";
  }
  if (!ignoreFoods && conflicts(r, c.rules).length) return "alimentos";
  return null;
}

/** Opciones de plato para una comida compartida, compatibles con todas las personas que participan. */
export function sharedAlternatives(
  slot: Moment,
  participants: MemberProfile[],
  members: Member[],
  book: RecipeBook,
  foods: Catalog,
  opts: { seed: string; maxActive?: number | null; fun?: boolean; exclude?: string[]; limit?: number },
): { recipeId: string; title: string; minutes: number; activeMinutes: number; fun: boolean }[] {
  const life = houseLifestyle(members);
  const ctxs = participants.map((p) =>
    ctxFor(p, book, foods, life, { variety: "media", seed: opts.seed }, opts.maxActive ?? null, !!opts.fun),
  );
  return book.recetas
    .filter((r) => r.momentos.includes(slot) || (opts.fun && isFun(r) && (slot === "almuerzo" || slot === "cena" || slot === "once")))
    .filter((r) => (opts.fun ? isFun(r) : !isFun(r)))
    .filter((r) => !(opts.exclude ?? []).includes(r.id))
    .filter((r) => ctxs.every((c) => !recipeIssue(r, c)))
    .slice(0, opts.limit ?? 12)
    .map((r) => ({ recipeId: r.id, title: r.nombre, minutes: r.tiempo, activeMinutes: r.activo, fun: isFun(r) }));
}
