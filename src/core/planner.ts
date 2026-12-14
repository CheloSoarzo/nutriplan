// Motor de minutas (fase C2). Código puro y determinista: con las mismas entradas y la misma semilla produce la
// misma minuta. No usa IA. Selecciona recetas de la biblioteca (db/catalog/recetas-minuta.json), filtra por
// restricciones, alergias (estrictas), equipamiento y tiempo, puntúa por gustos, variedad y presupuesto, ajusta
// porciones al objetivo del día y valida el resultado con tolerancias documentadas (docs/fase-c2.md).
import type { DayType, Food, Macros } from "./nutrition";
import { fitPortions } from "./fit";
import { dayTypeFor, familyOf, type Training } from "./day-type";
import { carbsPerHour } from "./sport-fuel";
import { isRecommendable, type FoodRules } from "./restrictions";
import type { Lifestyle } from "./lifestyle";

// ---------- Tipos ----------

export type PlanFood = {
  id: string;
  name: string;
  category: string;
  state: "crudo" | "cocido" | "procesado" | "preparacion";
  basis: "g" | "ml";
  per100: { kcal: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null };
  portions: { name: string; g: number }[];
  ingredients?: { id: string; g: number }[] | null;
  yieldG?: number | null;
  /** Gramos por ml (USDA) de un alimento medido en ml: los nutrientes son por 100 g (fase D: coherencia con el diario). */
  gPerMl?: number | null;
  /** Se puede usar para planificar (macros completos, no oculto). */
  usable: boolean;
};

export type RecipeIngredient = { id: string; g: number };
export type Recipe = {
  id: string;
  nombre: string;
  momentos: Moment[];
  ingredientes: RecipeIngredient[];
  tiempo: number;
  activo: number;
  dificultad: "facil" | "media";
  equipo: string[];
  instrucciones: string[];
  costo: "bajo" | "medio" | "alto";
  proteina: string;
  lotes: boolean;
  llevar: boolean;
  etiquetas: string[];
  /** Nota de seguridad alimentaria (C3), si la receta la tiene. */
  seguridad?: string[];
};
export type RecipeBook = {
  version: string;
  recetas: Recipe[];
  intercambios: Record<string, { ancla: "carbs" | "protein" | "fat" | "gramos"; ids: string[] }>;
  crudo_de: Record<string, string>;
  /** Fase D: cómo se compra cada preparación (ver scripts/recetas-minuta.py). */
  compra?: {
    /** Preparaciones que se compran hechas (no se separan en ingredientes). */
    listo: string[];
    /** Alimentos cocidos sin forma cruda en el catálogo: se compran así. */
    cocido_listo: string[];
    /** Preparaciones USDA sin receta que en casa se hacen con ingredientes (fracciones estimadas). */
    desglose: Record<string, { nota: string; partes: { id: string; frac: number }[] }>;
  };
};

export type Moment = "desayuno" | "colacion" | "almuerzo" | "once" | "cena";
export type SlotKey = Moment | "post" | "durante";
export const SLOT_LABEL: Record<SlotKey, string> = {
  desayuno: "Desayuno",
  colacion: "Colación",
  almuerzo: "Almuerzo",
  once: "Once",
  cena: "Cena",
  post: "Recuperación",
  durante: "Durante",
};
export const DEFAULT_TIMES: Record<Moment, string> = { desayuno: "08:00", colacion: "11:00", almuerzo: "13:30", once: "17:30", cena: "20:30" };
/** Configuraciones habituales (no se imponen cinco comidas). */
export const MEAL_PRESETS: Record<string, Moment[]> = {
  "3": ["desayuno", "almuerzo", "cena"],
  "3o": ["desayuno", "almuerzo", "once"],
  "4": ["desayuno", "almuerzo", "once", "cena"],
  "5": ["desayuno", "colacion", "almuerzo", "once", "cena"],
};
const SHARE: Record<SlotKey, number> = { desayuno: 0.25, colacion: 0.1, almuerzo: 0.35, once: 0.15, cena: 0.25, post: 0.1, durante: 0 };
/** Reparto parejo: las comidas principales pesan lo mismo; colaciones y recuperación, la mitad. */
const SHARE_EVEN: Record<SlotKey, number> = { desayuno: 0.25, colacion: 0.125, almuerzo: 0.25, once: 0.25, cena: 0.25, post: 0.125, durante: 0 };
export const shareOf = (o: Pick<PlanOptions, "share">) => (o.share === "parejo" ? SHARE_EVEN : SHARE);

/**
 * Tope razonable por ingrediente en una comida (g o ml comestibles). Evita porciones irreales al ajustar al
 * objetivo (p. ej. 330 g de papa). Si el tope impide llegar al objetivo, el día queda con aviso: no se fuerza.
 */
export function itemCap(f: Pick<PlanFood, "id" | "category" | "state" | "basis">): number {
  if (/^(aceite|manteca|margarina|mantequilla|ghee)/.test(f.id)) return 15;
  if (/^(papa|pure_papas|camote|yuca)/.test(f.id)) return 300;
  if (/^queso/.test(f.id)) return 80;
  switch (f.category) {
    case "carnes":
    case "pescados_mariscos":
      return 200;
    case "huevos":
      return 200;
    case "cereales":
      return f.state === "crudo" ? 110 : 300;
    case "legumbres":
      return f.state === "crudo" ? 110 : f.state === "preparacion" ? 120 : f.state === "procesado" ? 200 : 280;
    case "panes":
      return 140;
    case "frutos_secos":
    case "semillas":
      return 40;
    case "frutas":
      return 300;
    case "lacteos":
      return f.basis === "ml" || /^(leche|yogur|bebida)/.test(f.id) ? 400 : 200;
    case "preparaciones":
      return 600;
    default:
      return 400;
  }
}
const capped = (f: PlanFood, g: number) => Math.min(g, itemCap(f));
/** Ingredientes «principales» (no condimentos ni verduras de acompañamiento) para variedad dentro del día. */
const MAIN = new Set(["carnes", "pescados_mariscos", "legumbres", "cereales", "huevos", "panes", "lacteos"]);

export type PlanItem = {
  foodId: string;
  name: string;
  grams: number;
  basis: "g" | "ml";
  state: PlanFood["state"];
  /** Medida casera verificable (porción USDA), si la hay. */
  measure: string | null;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
};
export type MealTotals = { kcal: number; protein: number; carbs: number; fat: number; fiber: number | null };
export type PlanMeal = {
  idx: number;
  slot: SlotKey;
  label: string;
  time: string;
  recipeId: string | null;
  title: string;
  items: PlanItem[];
  totals: MealTotals;
  instructions: string[];
  minutes: number | null;
  activeMinutes: number | null;
  difficulty: Recipe["dificultad"] | null;
  equipment: string[];
  cost: Recipe["costo"] | null;
  portable: boolean;
  locked: boolean;
  note?: string;
  /** Momento FUN: la persona la eligió para disfrutar (no es premio ni falta). */
  fun?: boolean;
  /** Comida afuera: valores estimados con platos tipo (no del local), o sin estimar si no hay ítems. */
  eatOut?: { place: string; estimated: boolean };
  /** Sobra usada en esta comida. */
  leftoverId?: string;
  /** Fase C4: comida del grupo aceptada por la persona (su porción). No suma a su lista de compras personal. */
  shared?: { planId: string; version: number; key: string; mode: string; group: string };
  /** Fase D: porciones que representa la comida (minuta del grupo: suma de las personas). Sin valor = 1. */
  servings?: number;
};
export type PlanDayOut = {
  date: string;
  weekday: string;
  type: DayType;
  target: Macros;
  trainings: { sport: string; time: string; durationMin: number }[];
  meals: PlanMeal[];
  totals: MealTotals;
  status: "ok" | "aviso";
  notices: string[];
};

export type SlotConfig = { slot: Moment; time: string };
export type PlanOptions = {
  variety: "poca" | "media" | "mucha";
  /** Reparto de la energía entre comidas: «almuerzo» (almuerzo principal, habitual en Chile) o «parejo». Es una
   *  convención de organización, no una prescripción: cada comida se ajusta después dentro de rangos amplios. */
  share?: "almuerzo" | "parejo";
  /** Presupuesto para esta minuta (si no, el del estilo de vida). */
  budget?: "bajo" | "medio" | "alto";
  /** «Aprovechar mejor mis compras»: favorece recetas que comparten ingredientes, sin repetir platos. */
  reuse?: boolean;
  /** Alimentos disponibles en la despensa (no vencidos): suben en el orden. */
  pantry?: string[];
  /** Precio por 100 g o ml informado por la persona (CLP). Solo se usa si cubre los ingredientes principales. */
  prices?: Record<string, number>;
  /** Permite recetas del Momento FUN (solo cuando la persona las elige). */
  allowFun?: boolean;
  /** Minutos activos de cocina por preparación: 0 = no cocino. null = sin límite. */
  cookMinutes: number | null;
  /** Ingredientes (ids) que la persona quiere usar: suben en el orden. */
  include: string[];
  seed: string;
};
export type GenerateInput = {
  dates: string[];
  slots: SlotConfig[];
  targets: Record<DayType, Macros>;
  trainings: Training[];
  rules: FoodRules;
  lifestyle: Lifestyle;
  options: PlanOptions;
  /** Comidas bloqueadas: clave «fecha|índice» → comida que se conserva intacta. */
  locked?: Record<string, PlanMeal>;
  /** Recetas usadas en días anteriores (para variedad al regenerar un solo día o encadenar semanas). */
  history?: string[][];
};
export type GenerateResult = { ok: true; days: PlanDayOut[] } | { ok: false; problems: string[] };

export type Catalog = { get(id: string): PlanFood | undefined };

// ---------- Tolerancias (documentadas en docs/fase-c2.md) ----------

export const TOLERANCE = {
  /** Energía del día: ±10 % del objetivo. */
  kcal: 0.1,
  /** Proteína: al menos 90 % y no más de 135 % del objetivo. */
  proteinMin: 0.9,
  proteinMax: 1.35,
  /** Carbohidratos y grasas: ±20 %. */
  carbs: 0.2,
  fat: 0.2,
};

export function dayProblems(t: MealTotals, target: Macros): string[] {
  const out: string[] = [];
  const pct = (a: number, b: number) => Math.round((a / b) * 100);
  if (Math.abs(t.kcal / target.kcal - 1) > TOLERANCE.kcal) out.push(`energía ${pct(t.kcal, target.kcal)} % del objetivo`);
  if (t.protein / target.protein < TOLERANCE.proteinMin) out.push(`proteína ${Math.round(t.protein)} g de ${target.protein} g (${pct(t.protein, target.protein)} %)`);
  if (t.protein / target.protein > TOLERANCE.proteinMax) out.push(`proteína ${pct(t.protein, target.protein)} % del objetivo`);
  if (Math.abs(t.carbs / target.carbs - 1) > TOLERANCE.carbs) out.push(`carbohidratos ${pct(t.carbs, target.carbs)} % del objetivo`);
  if (Math.abs(t.fat / target.fat - 1) > TOLERANCE.fat) out.push(`grasas ${pct(t.fat, target.fat)} % del objetivo`);
  return out;
}

// ---------- Utilidades ----------

/** PRNG determinista (mulberry32) a partir de un texto. */
export function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
export const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
export const toMin = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(Math.round(min) % 60).padStart(2, "0")}`;

export function addDays(date: string, n: number) {
  return new Date(new Date(`${date}T12:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
}

/** Nutrientes de un ingrediente. Valor desconocido (fibra) queda null, nunca cero. */
export function itemOf(f: PlanFood, grams: number): PlanItem {
  // «grams» es la cantidad en la unidad del alimento (g o ml). Los nutrientes USDA son por 100 g: un líquido en ml
  // se convierte con su densidad, igual que el diario (meal-log.ts), para que la minuta y el registro cuadren.
  const k = (f.basis === "ml" && f.gPerMl ? grams * f.gPerMl : grams) / 100;
  const p = f.per100;
  const atwater = (p.protein ?? 0) * 4 + (p.carbs ?? 0) * 4 + (p.fat ?? 0) * 9;
  return {
    foodId: f.id,
    name: f.name,
    grams,
    basis: f.basis,
    state: f.state,
    measure: measureOf(f, grams),
    // Energía entera por ingrediente: así la suma de ingredientes, la tarjeta, la vista previa y la versión guardada
    // dan exactamente la misma cifra (C3: coherencia de calorías).
    kcal: Math.round((p.kcal ?? atwater) * k),
    protein: r1((p.protein ?? 0) * k),
    carbs: r1((p.carbs ?? 0) * k),
    fat: r1((p.fat ?? 0) * k),
    fiber: p.fiber == null ? null : r1(p.fiber * k),
  };
}

export function totalsOf(items: { kcal: number; protein: number; carbs: number; fat: number; fiber: number | null }[]): MealTotals {
  const fiberKnown = items.every((i) => i.fiber != null);
  return {
    kcal: Math.round(items.reduce((a, i) => a + i.kcal, 0)),
    protein: r1(items.reduce((a, i) => a + i.protein, 0)),
    carbs: r1(items.reduce((a, i) => a + i.carbs, 0)),
    fat: r1(items.reduce((a, i) => a + i.fat, 0)),
    fiber: fiberKnown ? r1(items.reduce((a, i) => a + (i.fiber ?? 0), 0)) : null,
  };
}

const FRACTION: [number, string][] = [
  [0.25, "¼"],
  [0.5, "½"],
  [0.75, "¾"],
];
function fractionText(n: number) {
  const whole = Math.floor(n + 0.001);
  const rest = n - whole;
  const f = FRACTION.find(([v]) => Math.abs(v - rest) < 0.01)?.[1] ?? "";
  if (!whole) return f || "0";
  return `${whole}${f}`;
}

/** Plural de una palabra en español (sustantivo o adjetivo de medida casera). */
function pluralWord(w: string) {
  if (/[aeiouáéó]$/.test(w)) return `${w}s`;
  if (/z$/.test(w)) return `${w.slice(0, -1)}ces`;
  const plain = w.replace(/ón$/, "on").replace(/án$/, "an").replace(/én$/, "en");
  return `${plain}es`;
}
/**
 * «plato hondo» → «platos hondos», «taza en rebanadas» → «tazas en rebanadas», «unidad mediana» → «unidades
 * medianas». Se pasan a plural el sustantivo y sus adjetivos hasta la primera preposición o paréntesis (fase E1).
 */
export function pluralMeasure(unit: string) {
  const words = unit.split(" ");
  let stop = false;
  return words
    .map((w, i) => {
      if (stop || (i > 0 && /^(de|del|en|con|para|sin|a|al|\(.*)$/.test(w)) || /^\(/.test(w)) {
        stop = true;
        return w;
      }
      return /s$/.test(w) && i > 0 ? w : pluralWord(w);
    })
    .join(" ");
}

/**
 * Medida casera verificable: solo con porciones de la fuente (USDA o receta de referencia). Las unidades se
 * redondean a ½ y las tazas y cucharadas a ¼. Si no calza razonablemente, null (se muestran solo gramos).
 */
export function measureOf(f: PlanFood, grams: number): string | null {
  for (const p of f.portions) {
    const m = /^(\d+(?:[.,]\d+)?|1\/2|1\/4|1\/3|media)\s+(.+)$/.exec(p.name);
    if (!m || !p.g) continue;
    const amount = m[1] === "media" || m[1] === "1/2" ? 0.5 : m[1] === "1/4" ? 0.25 : m[1] === "1/3" ? 1 / 3 : Number(m[1].replace(",", "."));
    const unitG = p.g / amount;
    const n = grams / unitG;
    // La porción de la fuente puede venir en plural («2 cucharadas»): se pasa a singular antes de contar.
    const unit = amount > 1 ? m[2].replace(/^(\S+?)(es|s)\b/, (_w, a: string, b: string) => (b === "es" && /(dad|ón|l|r)$/.test(a) ? a : b === "es" ? `${a}e` : a)) : m[2];
    const isUnit = /^(unidad|rebanada|marraqueta|hallulla|pan amasado|humita|filete|trutro|diente|hoja|tortilla)/.test(unit);
    // Fase E1: redondeo según el tamaño (no «29½ hojas»): unidades enteras desde 10, medias desde 3 en tazas.
    const step = isUnit ? (n >= 9.75 ? 1 : 0.5) : n >= 3 ? 0.5 : 0.25;
    const rounded = Math.round(n / step) * step;
    // Unidades enteras (huevos, panes) hasta 30: los totales del grupo también se leen en unidades.
    if (rounded < step || rounded > (isUnit ? 30 : 6) || Math.abs(rounded - n) / n > 0.15) continue;
    const plural = rounded > 1 ? pluralMeasure(unit) : unit;
    return `${fractionText(rounded)} ${plural}`;
  }
  return null;
}

function asFood(f: PlanFood): Food {
  const p = f.per100;
  return {
    id: f.id,
    name: f.name,
    per100: { kcal: p.kcal ?? 0, protein: p.protein ?? 0, carbs: p.carbs ?? 0, fat: p.fat ?? 0 },
    usualPortion: 100,
  };
}

/** Gramos de una unidad natural (huevo, fruta, pan) para redondear a unidades enteras o medias. */
function unitGrams(f: PlanFood): { g: number; step: number } | null {
  // Solo lo que se come por unidad entera: huevos, frutas individuales y panes (medio pan). La palta, el tomate o
  // la cebolla se usan por partes y quedan en gramos.
  const egg = f.category === "huevos" && f.id !== "clara_huevo";
  const fruit = /^(platano|manzana|pera|naranja|mandarina|kiwi|durazno|nectarin|damasco|ciruela)$/.test(f.id);
  const bread = /^(marraqueta|hallulla|pan_amasado)$/.test(f.id);
  if (!egg && !fruit && !bread) return null;
  const p = f.portions.find((x) => /^1 (unidad mediana|unidad|unidad grande|marraqueta|hallulla|pan amasado)\b/.test(x.name));
  if (!p) return null;
  return { g: p.g, step: bread ? 0.5 : 1 };
}

// ---------- Candidatos ----------

export type Context = { book: RecipeBook; foods: Catalog; rules: FoodRules; lifestyle: Lifestyle; options: PlanOptions };

const EQUIP_OK = (r: Recipe, l: Lifestyle) => {
  if (!l.equipment?.length) return true; // sin responder: no se supone que falte nada
  const have = new Set<string>(l.equipment);
  return r.equipo.every((e) => have.has(e) || (e === "cocina_gas" && have.has("cocina_gas")));
};

/** Motivo por el que una receta no sirve para esta persona (null = sirve). */
export function recipeProblem(r: Recipe, ctx: Context): string | null {
  for (const i of r.ingredientes) {
    const f = ctx.foods.get(i.id);
    if (!f || !f.usable) return `falta ${i.id} en el catálogo`;
    if (!isRecommendable(i.id, ctx.rules)) return ctx.rules.blocked[i.id] ?? "información de alérgenos incompleta";
  }
  if (!EQUIP_OK(r, ctx.lifestyle)) return "requiere equipamiento que no marcaste";
  const limit = ctx.options.cookMinutes;
  if (limit !== null) {
    // «No cocino»: solo armar (picar, mezclar, untar), sin cocina, horno ni air fryer.
    if (limit === 0 && (r.activo > 10 || r.equipo.some((e) => e === "horno" || e === "cocina_gas" || e === "air_fryer"))) return "requiere cocinar";
    if (limit > 0 && r.activo > limit) return `requiere ${r.activo} min de cocina`;
  }
  return null;
}

export const isFun = (r: Recipe) => r.etiquetas.includes("fun");

export function candidatesFor(moment: Moment, ctx: Context): Recipe[] {
  return ctx.book.recetas.filter((r) => r.momentos.includes(moment) && (ctx.options.allowFun || !isFun(r)) && !recipeProblem(r, ctx));
}

/** Costo estimado de una porción con precios de la persona (CLP). null si falta el precio de algún ingrediente principal. */
export function recipeCost(r: Recipe, foods: Catalog, prices: Record<string, number> | undefined): number | null {
  if (!prices) return null;
  let total = 0;
  for (const i of r.ingredientes) {
    const f = foods.get(i.id);
    const price = prices[i.id];
    if (price == null) {
      if (f && MAIN.has(f.category)) return null;
      continue; // condimentos y verduras sin precio: no se inventa, pero no bloquean la estimación
    }
    total += (price * i.g) / 100;
  }
  return Math.round(total);
}

type DayState = { proteins: Set<string>; foods: Set<string> };

/** Tipo de plato para la variedad: la primera palabra del nombre («Cazuela», «Lentejas», «Charquicán»). */
export function familyKey(r: Pick<Recipe, "nombre">): string {
  const w = r.nombre.trim().split(/\s+/)[0] ?? "";
  return "fam:" + w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Preparación larga o tradicional (cazuela, carbonada, pastel…): en el día a día, como mucho una por semana. */
export function isElaborate(r: Pick<Recipe, "dificultad" | "tiempo">): boolean {
  return r.dificultad === "media" || r.tiempo >= 60;
}

/** Sopas y caldos (cazuela, carbonada, crema…): como mucho dos por semana mientras haya alternativas. */
export function isSoup(r: Pick<Recipe, "nombre">): boolean {
  return /^(cazuela|carbonada|sopa|crema|caldo|ajiaco|valdiviano|chupe|consom)/.test(familyKey(r).slice(4));
}

function score(r: Recipe, slot: SlotKey, ctx: Context, used: Map<string, number>, dayIdx: number, today: DayState, rand: () => number, week: Set<string>, soupDays: number[] = [], heavyDays: number[] = []) {
  let s = rand() * 1.2;
  const pantry = new Set(ctx.options.pantry ?? []);
  for (const i of r.ingredientes) {
    if (ctx.rules.liked[i.id]) s += 1;
    if (ctx.rules.avoided[i.id]) s -= 3;
    if (ctx.options.include.includes(i.id)) s += 2;
    const main = MAIN.has(ctx.foods.get(i.id)?.category ?? "");
    if (pantry.has(i.id)) s += main ? 1.2 : 0.4;
    // Variedad dentro del día: el mismo ingrediente principal en dos comidas resta.
    if (main && today.foods.has(i.id)) s -= 0.9;
    // «Aprovechar mis compras»: compartir ingredientes con lo ya elegido en la semana suma (sin repetir platos).
    if (ctx.options.reuse && week.has(i.id)) s += main ? 0.7 : 0.2;
  }
  const budget = ctx.options.budget ?? ctx.lifestyle.budget;
  if (budget === "bajo") s += r.costo === "bajo" ? 1 : r.costo === "alto" ? -2.5 : -0.3;
  if (budget === "medio" && r.costo === "alto") s -= 0.5;
  const cost = budget === "bajo" ? recipeCost(r, ctx.foods, ctx.options.prices) : null;
  if (cost != null) s -= cost / 1500;
  // Variedad entre días: el mismo plato no vuelve dentro de la ventana (media: una semana) y el mismo tipo de plato
  // («Cazuela de ave» y «Cazuela de vacuno») tampoco se acerca demasiado. Con variedad baja sí se repite (cocinar en lote).
  const window = ctx.options.variety === "poca" ? 1 : ctx.options.variety === "media" ? 7 : 14;
  const last = used.get(r.id);
  if (last !== undefined && dayIdx - last < window) s -= 4 + (window - (dayIdx - last)) * 0.3;
  const famWindow = ctx.options.variety === "poca" ? 0 : ctx.options.variety === "media" ? 3 : 5;
  const famLast = used.get(familyKey(r));
  if (famLast !== undefined && dayIdx - famLast < famWindow) s -= famLast === dayIdx ? 3 : 2.5;
  if (ctx.options.variety !== "poca" && isSoup(r)) {
    const recent = soupDays.filter((d) => dayIdx - d < 7).length;
    if (recent >= 2) s -= 3.5;
    else if (recent === 1 && soupDays.includes(dayIdx)) s -= 3;
  }
  if (ctx.options.variety === "poca" && last !== undefined && dayIdx - last === 1 && r.lotes) s += 1; // cocinar una vez, comer dos
  if (today.proteins.has(r.proteina) && r.proteina !== "ninguna") s -= 1.5;
  const shifts = ctx.lifestyle.shifts;
  if ((slot === "almuerzo" || slot === "cena") && (shifts === "noche" || shifts === "rotativos" || ctx.lifestyle.work === "presencial") && r.llevar) s += 0.8;
  if ((ctx.lifestyle.cookMode === "lotes" || ctx.lifestyle.cookMode === "mixto") && r.lotes) s += 0.6;
  if (ctx.lifestyle.cookSkill === "basica" && r.dificultad === "media") s -= 0.8;
  // 14/12 (Chelo): el día a día de una dieta es simple (pollo, carne, atún, arroz, fideos, ensaladas, verduras
  // salteadas). Las preparaciones largas o tradicionales (cazuela, carbonada, pastel, charquicán…) quedan como algo
  // ocasional: siguen disponibles, pero pierden frente a un plato simple.
  if (slot === "almuerzo" || slot === "cena") {
    if (r.dificultad === "media") s -= 1.5;
    if (r.tiempo >= 60) s -= 1;
    if (r.dificultad === "facil" && r.activo <= 20 && r.tiempo <= 40) s += 0.8;
    if (isElaborate(r) && heavyDays.some((d) => dayIdx - d < 7)) s -= 3;
  }
  if (slot === "post") s += Math.min(2, r.ingredientes.reduce((a, i) => a + (ctx.foods.get(i.id)?.per100.protein ?? 0) * (i.g / 100), 0) / 8);
  return s;
}

// ---------- Armado ----------

export function mealFromRecipe(r: Recipe, slot: SlotKey, time: string, idx: number, foods: Catalog, factor = 1): PlanMeal {
  const items = r.ingredientes.map((i) => {
    const f = foods.get(i.id)!;
    return itemOf(f, Math.max(1, Math.round(factor > 1 ? Math.max(i.g, capped(f, i.g * factor)) : i.g * factor)));
  });
  return {
    idx,
    slot,
    label: SLOT_LABEL[slot],
    time,
    recipeId: r.id,
    title: r.nombre,
    items,
    totals: totalsOf(items),
    instructions: r.instrucciones,
    minutes: r.tiempo,
    activeMinutes: r.activo,
    difficulty: r.dificultad,
    equipment: r.equipo,
    cost: r.costo,
    portable: r.llevar,
    locked: false,
  };
}

function duringMeal(t: Training, idx: number, foods: Catalog): PlanMeal | null {
  const iso = foods.get("bebida_isotonica");
  if (!iso) return null;
  const h = t.durationMin / 60;
  const ml = Math.round((500 * h) / 50) * 50;
  const carbs = Math.round(carbsPerHour(t) * h);
  const items = [itemOf(iso, ml)];
  const missing = Math.max(0, Math.round(carbs - items[0].carbs));
  return {
    idx,
    slot: "durante",
    label: SLOT_LABEL.durante,
    time: t.time,
    recipeId: null,
    title: `Durante ${t.sport.toLowerCase()} (${t.durationMin} min)`,
    items,
    totals: totalsOf(items),
    instructions: ["Toma sorbos cada 15 a 20 minutos desde los 20–30 minutos de iniciar.", "Prueba en entrenamientos lo que vas a usar en competencia."],
    minutes: null,
    activeMinutes: null,
    difficulty: null,
    equipment: [],
    cost: null,
    portable: true,
    locked: false,
    note: `Referencia: ${carbs} g de carbohidratos en la sesión.${missing >= 15 ? ` La bebida aporta unos ${carbs - missing} g; el resto, con alimentos que ya hayas probado entrenando.` : ""}`,
  };
}

/** Ajusta las porciones del día al objetivo. Lo bloqueado y lo de «durante» no se toca. */
export function fitDay(meals: PlanMeal[], target: Macros, foods: Catalog): PlanMeal[] {
  const flat = meals.flatMap((m) =>
    m.items.map((it) => ({ food: asFood(foods.get(it.foodId) ?? fallbackFood(it)), grams: it.grams, fixed: m.locked || m.slot === "durante" })),
  );
  const grams = fitPortions(flat, target);
  let k = 0;
  return meals.map((m) => {
    if (m.locked || m.slot === "durante") {
      k += m.items.length;
      return m;
    }
    const items = m.items.map((it) => {
      const f = foods.get(it.foodId);
      let g = grams[k++];
      if (f && g > it.grams) g = Math.max(it.grams, capped(f, g));
      const u = f ? unitGrams(f) : null;
      if (u) g = Math.max(u.step, Math.round(g / u.g / u.step) * u.step) * u.g;
      return f ? itemOf(f, Math.round(g)) : it;
    });
    return { ...m, items, totals: totalsOf(items) };
  });
}

function fallbackFood(it: PlanItem): PlanFood {
  const k = it.grams ? 100 / it.grams : 0;
  return {
    id: it.foodId,
    name: it.name,
    category: "otros",
    state: it.state,
    basis: it.basis,
    per100: { kcal: it.kcal * k, protein: it.protein * k, carbs: it.carbs * k, fat: it.fat * k, fiber: it.fiber == null ? null : it.fiber * k },
    portions: [],
    usable: false,
  };
}

function errorOf(t: MealTotals, target: Macros) {
  return (
    Math.abs(t.kcal / target.kcal - 1) * 3 +
    Math.max(0, TOLERANCE.proteinMin - t.protein / target.protein) * 5 +
    Math.max(0, t.protein / target.protein - TOLERANCE.proteinMax) * 2 +
    Math.abs(t.carbs / target.carbs - 1) +
    Math.abs(t.fat / target.fat - 1)
  );
}

/** Momentos del día (configuración + deporte). Nunca se agrega ayuno: si no hay comidas configuradas se usan 4. */
export function slotsForDay(config: SlotConfig[], trainings: Training[]): { slot: SlotKey; time: string; training?: Training }[] {
  const base = (config.length ? config : MEAL_PRESETS["4"].map((s) => ({ slot: s, time: DEFAULT_TIMES[s] }))).map((c) => ({ slot: c.slot as SlotKey, time: c.time }));
  const main = [...trainings].filter((t) => familyOf(t.sport) !== "bajo impacto" && t.durationMin >= 45).sort((a, b) => b.durationMin - a.durationMin)[0];
  const out: { slot: SlotKey; time: string; training?: Training }[] = [...base];
  if (main) {
    const start = toMin(main.time);
    if (start !== null) {
      const end = start + main.durationMin;
      // Recuperación 30 min después, salvo que una comida configurada ya caiga dentro de la hora siguiente.
      const near = base.some((b) => {
        const m = toMin(b.time);
        return m !== null && m >= end && m - end <= 75;
      });
      if (!near && end + 30 < 23 * 60) out.push({ slot: "post", time: hhmm(end + 30), training: main });
      if (familyOf(main.sport) === "resistencia" && main.durationMin >= 90) out.push({ slot: "durante", time: main.time, training: main });
    }
  }
  return out.sort((a, b) => (toMin(a.time) ?? 0) - (toMin(b.time) ?? 0));
}

export function targetForDay(type: DayType, ofDay: Training[], targets: Record<DayType, Macros>): Macros {
  const base = targets[type];
  if (type !== "prolongado" && type !== "competencia") return base;
  const extra = ofDay.filter((t) => familyOf(t.sport) === "resistencia").reduce((a, t) => a + Math.max(0, carbsPerHour(t) * (t.durationMin / 60) - 150), 0);
  const carbs = Math.round(extra / 5) * 5;
  return carbs ? { ...base, carbs: base.carbs + carbs, kcal: base.kcal + carbs * 4 } : base;
}

const ATTEMPTS = 14;

/** Genera los días pedidos. Si algún momento no tiene ninguna receta compatible, no se genera nada y se explica por qué. */
export function generatePlan(input: GenerateInput, book: RecipeBook, foods: Catalog): GenerateResult {
  const ctx: Context = { book, foods, rules: input.rules, lifestyle: input.lifestyle, options: input.options };
  const problems: string[] = [];
  const moments = new Set<Moment>(input.slots.map((s) => s.slot));
  if (!moments.size) for (const m of MEAL_PRESETS["4"]) moments.add(m);
  const hasTraining = input.trainings.some((t) => input.dates.includes(t.date));
  if (hasTraining) moments.add("colacion");
  for (const m of moments) {
    if (!candidatesFor(m, ctx).length) {
      const reasons = new Map<string, number>();
      for (const r of book.recetas.filter((x) => x.momentos.includes(m))) {
        const why = recipeProblem(r, ctx) ?? "";
        reasons.set(why, (reasons.get(why) ?? 0) + 1);
      }
      const top = [...reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => w);
      if (input.slots.some((s) => s.slot === m) || m === "colacion")
        problems.push(`No hay preparaciones compatibles para ${SLOT_LABEL[m].toLowerCase()} (${top.join("; ")}).`);
    }
  }
  if (problems.length) return { ok: false, problems };

  const used = new Map<string, number>();
  const weekFoods = new Set<string>();
  const byId = new Map(book.recetas.map((r) => [r.id, r]));
  const soupDays: number[] = [];
  const heavyDays: number[] = [];
  (input.history ?? []).forEach((day, i) =>
    day.forEach((id) => {
      const at = i - (input.history?.length ?? 0);
      used.set(id, at);
      const r = byId.get(id);
      if (r) used.set(familyKey(r), at);
      if (r && isSoup(r)) soupDays.push(at);
      if (r && isElaborate(r) && (r.momentos.includes("almuerzo") || r.momentos.includes("cena"))) heavyDays.push(at);
    }),
  );
  const days: PlanDayOut[] = [];
  input.dates.forEach((date, dayIdx) => {
    const ofDay = input.trainings.filter((t) => t.date === date).sort((a, b) => a.time.localeCompare(b.time));
    const type = dayTypeFor(ofDay);
    const target = targetForDay(type, ofDay, input.targets);
    const slots = slotsForDay(input.slots, ofDay);
    let best: { meals: PlanMeal[]; err: number } | null = null;
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const rand = rng(`${input.options.seed}|${date}|${attempt}`);
      const today: DayState = { proteins: new Set<string>(), foods: new Set<string>() };
      const todayIds = new Set<string>();
      const picked: PlanMeal[] = [];
      const SH = shareOf(input.options);
      const share = slots.reduce((a, s) => a + SH[s.slot], 0) || 1;
      slots.forEach((s, idx) => {
        const lock = input.locked?.[`${date}|${idx}`];
        if (lock) {
          picked.push({ ...lock, idx, time: lock.time, locked: true });
          return;
        }
        if (s.slot === "durante") {
          const d = s.training ? duringMeal(s.training, idx, foods) : null;
          if (d) picked.push(d);
          return;
        }
        const moment: Moment = s.slot === "post" ? "colacion" : s.slot;
        const list = candidatesFor(moment, ctx).filter((r) => !todayIds.has(r.id));
        const ranked = list.map((r) => ({ r, s: score(r, s.slot, ctx, used, dayIdx, today, rand, weekFoods, soupDays, heavyDays) })).sort((a, b) => b.s - a.s);
        if (!ranked.length) return;
        const r = ranked[0].r;
        today.proteins.add(r.proteina);
        for (const i of r.ingredientes) if (MAIN.has(foods.get(i.id)?.category ?? "")) today.foods.add(i.id);
        todayIds.add(r.id);
        const raw = r.ingredientes.reduce((a, i) => a + (foods.get(i.id)?.per100.kcal ?? 0) * (i.g / 100), 0);
        const want = (target.kcal * SH[s.slot]) / share;
        const factor = Math.min(1.35, Math.max(0.75, raw ? want / raw : 1));
        picked.push(mealFromRecipe(r, s.slot, s.time, idx, foods, factor));
      });
      const fitted = fitDay(picked, target, foods);
      const err = errorOf(totalsOf(fitted.flatMap((m) => m.items)), target);
      if (!best || err < best.err) best = { meals: fitted, err };
      if (err < 0.12) break;
    }
    const meals = best!.meals.map((m, i) => ({ ...m, idx: i }));
    for (const m of meals)
      if (m.recipeId) {
        used.set(m.recipeId, dayIdx);
        const r = byId.get(m.recipeId);
        if (r) used.set(familyKey(r), dayIdx);
        if (r && isSoup(r)) soupDays.push(dayIdx);
        if (r && isElaborate(r) && (m.slot === "almuerzo" || m.slot === "cena")) heavyDays.push(dayIdx);
      }
    for (const m of meals) for (const i of m.items) weekFoods.add(i.foodId);
    const totals = totalsOf(meals.flatMap((m) => m.items));
    const issues = dayProblems(totals, target);
    const notices: string[] = [];
    if (issues.length) notices.push(`Fuera de tolerancia: ${issues.join(", ")}. Ajusta una porción o cambia un plato.`);
    days.push({
      date,
      weekday: weekdayOf(date),
      type,
      target,
      trainings: ofDay.map((t) => ({ sport: t.sport, time: t.time, durationMin: t.durationMin })),
      meals,
      totals,
      status: issues.length ? "aviso" : "ok",
      notices,
    });
  });
  return { ok: true, days };
}

/** Recalcula totales, estado y avisos de un día después de un cambio puntual (sin regenerar nada). */
export function refreshDay(d: PlanDayOut): PlanDayOut {
  const totals = totalsOf(d.meals.flatMap((m) => m.items));
  const issues = dayProblems(totals, d.target);
  return {
    ...d,
    meals: d.meals.map((m) => ({ ...m, totals: totalsOf(m.items) })),
    totals,
    status: issues.length ? "aviso" : "ok",
    // Con un Momento FUN o una comida afuera, el aviso es neutro: nunca se sugiere compensar, recortar ni saltarse comidas.
    notices: issues.length
      ? [
          d.meals.some((m) => m.fun || m.eatOut)
            ? `Hoy queda distinto a tu referencia (${issues.join(", ")}). Es solo información: no necesitas compensarlo.`
            : `Fuera de tolerancia: ${issues.join(", ")}. Ajusta una porción o cambia un plato.`,
        ]
      : [],
  };
}

// ---------- Equivalencias ----------

export type Delta = { kcal: number; protein: number; carbs: number; fat: number };
const deltaOf = (a: MealTotals, b: MealTotals): Delta => ({
  kcal: Math.round(b.kcal - a.kcal),
  protein: r1(b.protein - a.protein),
  carbs: r1(b.carbs - a.carbs),
  fat: r1(b.fat - a.fat),
});

export type MealOption = { recipeId: string; title: string; meal: PlanMeal; delta: Delta; minutes: number; activeMinutes: number; reason: string };

/**
 * Platos alternativos para el mismo momento, escalados a la energía del plato actual (entre 60 % y 160 % de la
 * receta). Se muestra la diferencia de cada macronutriente: no son nutricionalmente idénticos.
 */
export function mealAlternatives(meal: PlanMeal, ctx: Context, opts: { quick?: boolean; limit?: number; maxActive?: number | null; portable?: boolean } = {}): MealOption[] {
  const moment: Moment = meal.slot === "post" ? "colacion" : meal.slot === "durante" ? "colacion" : meal.slot;
  // «No tengo tiempo» (C3): tope de minutos activos y, si hay que llevar, solo preparaciones transportables.
  const maxActive = opts.maxActive ?? (opts.quick ? 15 : null);
  const list = candidatesFor(moment, ctx).filter((r) => r.id !== meal.recipeId && (maxActive == null || r.activo <= maxActive) && (!opts.portable || r.llevar));
  return list
    .map((r) => {
      const raw = mealFromRecipe(r, meal.slot, meal.time, meal.idx, ctx.foods);
      const factor = Math.min(1.6, Math.max(0.6, raw.totals.kcal ? meal.totals.kcal / raw.totals.kcal : 1));
      const m = mealFromRecipe(r, meal.slot, meal.time, meal.idx, ctx.foods, factor);
      const delta = deltaOf(meal.totals, m.totals);
      const closeness = Math.abs(delta.kcal) / 50 + Math.abs(delta.protein) / 8;
      const liked = r.ingredientes.some((i) => ctx.rules.liked[i.id]) ? -0.5 : 0;
      const avoided = r.ingredientes.some((i) => ctx.rules.avoided[i.id]) ? 3 : 0;
      return { o: { recipeId: r.id, title: r.nombre, meal: m, delta, minutes: r.tiempo, activeMinutes: r.activo, reason: r.activo <= 10 ? "rápida" : r.lotes ? "sirve para cocinar por lotes" : "" }, k: closeness + liked + avoided };
    })
    .sort((a, b) => a.k - b.k)
    .slice(0, opts.limit ?? 6)
    .map((x) => x.o);
}

export type FoodOption = { foodId: string; name: string; grams: number; item: PlanItem; delta: Delta; group: string; note: string };

/** Grupo de intercambio de un alimento (almidones, proteínas, frutas, lácteos, grasas, verduras). */
export function groupOf(foodId: string, book: RecipeBook): string | null {
  for (const [g, v] of Object.entries(book.intercambios)) if (v.ids.includes(foodId)) return g;
  return null;
}

const GROUP_LABEL: Record<string, string> = {
  almidones: "carbohidratos",
  proteinas: "proteína",
  frutas: "carbohidratos",
  lacteos: "proteína",
  grasas: "grasas",
  verduras: "gramos",
};

/**
 * Intercambios de un ingrediente dentro de su grupo, con la cantidad que iguala el nutriente ancla del grupo
 * (p. ej. carbohidratos en almidones). Se limita la cantidad a 2,5 veces la original para no proponer porciones
 * irreales; en ese caso se avisa que no alcanza el mismo aporte.
 */
export function foodAlternatives(item: PlanItem, ctx: Context, limit = 8): FoodOption[] {
  const group = groupOf(item.foodId, ctx.book);
  if (!group) return [];
  const { ancla, ids } = ctx.book.intercambios[group];
  const out: FoodOption[] = [];
  for (const id of ids) {
    if (id === item.foodId) continue;
    const f = ctx.foods.get(id);
    if (!f || !f.usable || !isRecommendable(id, ctx.rules)) continue;
    const per = ancla === "gramos" ? null : (f.per100[ancla] ?? 0);
    const want = ancla === "gramos" ? item.grams : item[ancla];
    let grams = ancla === "gramos" || !per ? item.grams : (want / per) * 100;
    let note = "";
    const max = Math.max(item.grams * 2.5, 30);
    if (grams > max) {
      grams = max;
      note = `No alcanza el mismo aporte de ${GROUP_LABEL[group]} con una porción razonable.`;
    }
    const u = unitGrams(f);
    grams = u ? Math.max(u.step, Math.round(grams / u.g / u.step) * u.step) * u.g : grams < 20 ? Math.max(1, Math.round(grams)) : Math.round(grams / 5) * 5;
    const it = itemOf(f, Math.round(grams));
    out.push({ foodId: id, name: f.name, grams: it.grams, item: it, delta: deltaOf(totalsOf([item]), totalsOf([it])), group, note });
  }
  const avoided = (id: string) => (ctx.rules.avoided[id] ? 1 : 0);
  return out.sort((a, b) => avoided(a.foodId) - avoided(b.foodId) || Math.abs(a.delta.kcal) - Math.abs(b.delta.kcal)).slice(0, limit);
}

/** Cambia la porción de una comida completa (factor) o de un ingrediente (gramos). */
export function scaleMeal(meal: PlanMeal, factor: number, foods: Catalog): PlanMeal {
  const f = Math.min(2, Math.max(0.5, factor));
  const items = meal.items.map((it) => {
    const food = foods.get(it.foodId);
    return food ? itemOf(food, Math.max(1, Math.round(it.grams * f))) : it;
  });
  return { ...meal, items, totals: totalsOf(items) };
}
