// Diario de comidas (fase B): reglas puras para calcular y validar lo que la persona comió.
// El servidor es la única fuente de los cálculos definitivos: el teléfono manda solo qué alimento y cuánto.
import { energyFromMacros, type Macros } from "./nutrition";
import { isIsoDate } from "./dates";

export const SLOTS = ["desayuno", "almuerzo", "once", "cena", "colacion"] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_LABEL: Record<Slot, string> = {
  desayuno: "Desayuno",
  almuerzo: "Almuerzo",
  once: "Once",
  cena: "Cena",
  colacion: "Colaciones",
};
export const ORIGINS = ["manual", "texto", "plan", "asistente", "foto"] as const;
export type Origin = (typeof ORIGINS)[number];
export const UNITS = ["g", "ml", "unidad", "porcion"] as const;
export type Unit = (typeof UNITS)[number];

/** Momento del plan → momento del diario (Pre-entreno, Durante y Colación van a colaciones). */
export function slotFromPlan(slot: string): Slot {
  const s = slot.toLowerCase();
  if (s.startsWith("desayuno")) return "desayuno";
  if (s.startsWith("almuerzo")) return "almuerzo";
  if (s.startsWith("once")) return "once";
  if (s.startsWith("cena")) return "cena";
  return "colacion";
}

/** Momento sugerido según la hora local (la persona lo puede cambiar). */
export function slotForTime(hhmm: string): Slot {
  const h = Number(hhmm.slice(0, 2));
  if (h < 11) return "desayuno";
  if (h < 16) return "almuerzo";
  if (h < 20) return "once";
  return "cena";
}

export type Nutrients = Macros & { fiber: number | null };

/** Datos de un alimento resueltos por el servidor (catálogo o alimento propio). */
export type FoodData = {
  ref: string;
  name: string;
  /**
   * Por 100 g. `kcal` es la energía declarada por la fuente (USDA, etiqueta o receta). Si falta, se calcula con
   * 4/4/9 desde los macros. No se reemplaza la declarada por el cálculo: la diferencia puede venir de fibra,
   * alcohol o redondeos de la etiqueta.
   */
  per100: { kcal?: number | null; protein: number; carbs: number; fat: number; fiber: number | null };
  basis: "g" | "ml";
  /** Gramos por ml (solo líquidos con medida de volumen en la fuente). Sin dato, 1 ml se cuenta como 1 g. */
  density?: number | null;
  /** Gramos de una porción o unidad habitual, si se conoce. */
  portionGrams: number | null;
  portionName: string | null;
  source: string;
  estimated: boolean;
};

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Nutrientes de una cantidad. Energía declarada por la fuente; si no hay, 4/4/9 desde los macros (ADR-007). */
export function itemNutrients(food: FoodData, grams: number): Nutrients {
  const f = grams / 100;
  const protein = food.per100.protein * f;
  const carbs = food.per100.carbs * f;
  const fat = food.per100.fat * f;
  const declared = food.per100.kcal;
  return {
    kcal: r1(typeof declared === "number" && Number.isFinite(declared) ? declared * f : energyFromMacros({ protein, carbs, fat })),
    protein: r1(protein),
    carbs: r1(carbs),
    fat: r1(fat),
    fiber: food.per100.fiber === null ? null : r1(food.per100.fiber * f),
  };
}

/** Suma de nutrientes. La fibra se suma con lo que se conoce y se marca si está completa. */
export function sumNutrients(list: Nutrients[]): Nutrients & { fiberComplete: boolean } {
  const out = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 as number | null, fiberComplete: list.length > 0 };
  let anyFiber = false;
  for (const n of list) {
    out.kcal += n.kcal;
    out.protein += n.protein;
    out.carbs += n.carbs;
    out.fat += n.fat;
    if (n.fiber === null) out.fiberComplete = false;
    else {
      anyFiber = true;
      out.fiber = (out.fiber ?? 0) + n.fiber;
    }
  }
  return {
    kcal: r1(out.kcal),
    protein: r1(out.protein),
    carbs: r1(out.carbs),
    fat: r1(out.fat),
    fiber: anyFiber ? r1(out.fiber ?? 0) : null,
    fiberComplete: out.fiberComplete,
  };
}

/** Gramos a partir de cantidad y unidad. null si la unidad no se puede convertir para ese alimento. */
export function gramsFor(food: FoodData, quantity: number, unit: Unit): number | null {
  if (!(quantity > 0) || !Number.isFinite(quantity)) return null;
  if (unit === "g") return quantity;
  if (unit === "ml") return food.density ? Math.round(quantity * food.density * 10) / 10 : quantity;
  return food.portionGrams ? quantity * food.portionGrams : null;
}

export type ItemInput = { ref: string; quantity: number; unit: Unit };
export type MealInput = {
  date: string;
  time: string | null;
  slot: Slot;
  origin: Origin;
  plannedMealId: string | null;
  title: string | null;
  idempotencyKey: string | null;
  items: ItemInput[];
};

export const MAX_ITEMS = 30;
const REF = /^(catalog|custom):[A-Za-z0-9_-]{1,64}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const KEY = /^[A-Za-z0-9:_.-]{8,120}$/;

const has = <T extends readonly string[]>(list: T, v: unknown): v is T[number] => typeof v === "string" && (list as readonly string[]).includes(v);

/**
 * Valida lo que manda el teléfono. Solo acepta referencias a alimentos y cantidades: cualquier valor nutricional
 * que venga del navegador se ignora (el servidor calcula). `partial` = edición (campos opcionales).
 */
export function parseMealInput(
  input: unknown,
  opts: { partial?: boolean; today: string; maxPastDays?: number } = { today: "" },
): { meal: Partial<MealInput> } | { problem: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { problem: "Datos de la comida no válidos." };
  const v = input as Record<string, unknown>;
  const out: Partial<MealInput> = {};
  const need = (k: string) => !opts.partial || k in v;
  if (need("date")) {
    if (!isIsoDate(v.date)) return { problem: "Fecha no válida." };
    if (opts.today && v.date > opts.today) return { problem: "No se pueden registrar comidas en una fecha futura." };
    out.date = v.date;
  }
  if ("time" in v) {
    if (v.time !== null && v.time !== "" && !(typeof v.time === "string" && TIME.test(v.time))) return { problem: "Hora no válida." };
    out.time = typeof v.time === "string" && v.time ? v.time : null;
  } else if (!opts.partial) out.time = null;
  if (need("slot")) {
    if (!has(SLOTS, v.slot)) return { problem: "Elige el momento del día." };
    out.slot = v.slot;
  }
  if (!opts.partial) {
    if (!has(ORIGINS, v.origin)) return { problem: "Origen no válido." };
    out.origin = v.origin;
    const pm = v.plannedMealId;
    if (pm !== undefined && pm !== null && !(typeof pm === "string" && pm.length <= 80 && /^[\w-]+$/.test(pm)))
      return { problem: "Comida del plan no válida." };
    out.plannedMealId = typeof pm === "string" ? pm : null;
    const k = v.idempotencyKey;
    if (k !== undefined && k !== null && !(typeof k === "string" && KEY.test(k))) return { problem: "Clave de envío no válida." };
    out.idempotencyKey = typeof k === "string" ? k : null;
  }
  if ("title" in v || !opts.partial) {
    out.title = typeof v.title === "string" && v.title.trim() ? v.title.trim().slice(0, 120) : null;
  }
  if ("items" in v || (!opts.partial && out.origin !== "plan")) {
    if (!Array.isArray(v.items) || v.items.length === 0) return { problem: "Agrega al menos un alimento." };
    if (v.items.length > MAX_ITEMS) return { problem: `Máximo ${MAX_ITEMS} alimentos por comida.` };
    const items: ItemInput[] = [];
    for (const raw of v.items) {
      if (!raw || typeof raw !== "object") return { problem: "Alimento no válido." };
      const it = raw as Record<string, unknown>;
      if (typeof it.ref !== "string" || !REF.test(it.ref))
        return { problem: "Hay un alimento sin datos. Búscalo o créalo antes de guardar." };
      const quantity = typeof it.quantity === "number" ? it.quantity : typeof it.grams === "number" ? it.grams : NaN;
      const unit = it.unit === undefined && typeof it.grams === "number" ? "g" : it.unit;
      if (!has(UNITS, unit)) return { problem: "Unidad no válida." };
      if (!(quantity > 0) || quantity > 5000 || !Number.isFinite(quantity)) return { problem: "Revisa las cantidades." };
      items.push({ ref: it.ref, quantity: Math.round(quantity * 100) / 100, unit });
    }
    out.items = items;
  }
  return { meal: out };
}

export type DayBalance = {
  target: Macros | null;
  consumed: Nutrients & { fiberComplete: boolean };
  /** Objetivo menos consumido (puede ser negativo: se muestra tal cual, sin esconderlo). */
  remaining: Macros | null;
  exceeded: boolean;
};

/** Balance del día: única fuente de verdad para Hoy, el diario y el asistente. */
export function dayBalance(target: Macros | null, meals: Nutrients[]): DayBalance {
  const consumed = sumNutrients(meals);
  if (!meals.length) consumed.fiberComplete = false;
  const remaining = target
    ? {
        kcal: Math.round(target.kcal - consumed.kcal),
        protein: Math.round(target.protein - consumed.protein),
        carbs: Math.round(target.carbs - consumed.carbs),
        fat: Math.round(target.fat - consumed.fat),
      }
    : null;
  return { target, consumed, remaining, exceeded: !!remaining && remaining.kcal < 0 };
}

/** Valores de un alimento propio ingresado por la persona (por 100 g, por porción o desde la etiqueta). */
export type CustomFoodInput = {
  name: string;
  basis: "g" | "ml";
  /** Cantidad a la que corresponden los valores ingresados (100 si son por 100 g). */
  per: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  labelKcal: number | null;
  unitName: string | null;
  unitGrams: number | null;
  source: "etiqueta" | "persona" | "estimado";
};

const numOrNull = (x: unknown) => (x === null || x === undefined || x === "" ? null : typeof x === "number" && Number.isFinite(x) ? x : NaN);

/**
 * Valida un alimento propio. Exige proteínas, carbohidratos y grasas (nunca se asume cero por falta de dato) y
 * los lleva a 100 g. Si viene la energía de la etiqueta, debe ser coherente con los macros.
 */
export function parseCustomFood(input: unknown):
  | { food: Omit<CustomFoodInput, "per"> & { estimated: boolean } }
  | { problem: string } {
  if (!input || typeof input !== "object") return { problem: "Datos del alimento no válidos." };
  const v = input as Record<string, unknown>;
  const name = typeof v.name === "string" ? v.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 80) return { problem: "Escribe el nombre del alimento." };
  const basis = v.basis === "ml" ? "ml" : "g";
  const per = numOrNull(v.per) ?? 100;
  if (!(per > 0 && per <= 3000)) return { problem: "Indica a cuántos gramos o ml corresponden los valores." };
  const p = numOrNull(v.protein), c = numOrNull(v.carbs), f = numOrNull(v.fat);
  if (p === null || c === null || f === null)
    return { problem: "Faltan proteínas, carbohidratos o grasas. Cópialos de la etiqueta o escribe una estimación marcada como estimada." };
  if ([p, c, f].some((x) => Number.isNaN(x) || x < 0)) return { problem: "Revisa los valores: deben ser números positivos." };
  const k = 100 / per;
  const protein = r1(p * k), carbs = r1(c * k), fat = r1(f * k);
  if (protein + carbs + fat > 100.5) return { problem: "Los macros superan el peso del alimento: revisa si son por porción o por 100 g." };
  const fiberRaw = numOrNull(v.fiber);
  if (Number.isNaN(fiberRaw) || (fiberRaw !== null && fiberRaw < 0)) return { problem: "Revisa la fibra." };
  const kcalRaw = numOrNull(v.labelKcal);
  if (Number.isNaN(kcalRaw) || (kcalRaw !== null && kcalRaw < 0)) return { problem: "Revisa las calorías." };
  const labelKcal = kcalRaw === null ? null : r1(kcalRaw * k);
  const computed = energyFromMacros({ protein, carbs, fat });
  if (labelKcal !== null && Math.abs(labelKcal - computed) > Math.max(25, computed * 0.2))
    return { problem: `Las calorías (${Math.round(labelKcal)} por 100 g) no calzan con los macros (${Math.round(computed)}). Revisa los valores.` };
  if (computed === 0 && labelKcal === null)
    return { problem: "Con todo en cero el alimento no tendría calorías. Si es así (por ejemplo, agua), escribe 0 en calorías desde la etiqueta." };
  const unitName = typeof v.unitName === "string" && v.unitName.trim() ? v.unitName.trim().slice(0, 30) : null;
  const ug = numOrNull(v.unitGrams);
  if (Number.isNaN(ug) || (ug !== null && !(ug >= 1 && ug <= 3000))) return { problem: "Revisa los gramos de la porción." };
  const source = v.source === "etiqueta" || v.source === "estimado" ? v.source : "persona";
  return {
    food: {
      name,
      basis,
      protein,
      carbs,
      fat,
      fiber: fiberRaw === null ? null : r1(fiberRaw * k),
      labelKcal,
      unitName: unitName && ug ? unitName : null,
      unitGrams: unitName && ug ? ug : null,
      source,
      estimated: source === "estimado" || v.estimated === true,
    },
  };
}
