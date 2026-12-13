import type { DayType, Macros } from "@/core/nutrition";
import { dayTypeFor, familyOf, type Training } from "@/core/day-type";
import { carbsPerHour } from "@/core/sport-fuel";
import { fitPortions } from "@/core/fit";
import { food } from "@/mocks/catalog";
import { compatibleMeal, itemsProblem, NO_RULES, type FoodRules } from "@/core/restrictions";
import { SWAPS } from "@/ai/swaps";
import { daysBetween, localDate } from "@/core/dates";

// Minutas base y armado del día. Los objetivos se calculan con los datos de la persona (core/targets.ts);
// TARGETS queda como valor de referencia cuando aún no completa su perfil.

export type MealItem = { foodId: string; grams: number; measure?: string | null; state?: string };
export type MealStatus = "registrada" | "pendiente" | "proxima";

export type PlannedMeal = {
  id: string;
  slot: "Desayuno" | "Colación" | "Almuerzo" | "Pre-entreno" | "Once" | "Cena" | "Durante";
  time: string;
  title: string;
  items: MealItem[];
  status?: MealStatus;
  source?: "foto" | "voz" | "texto" | "código";
  free?: boolean;
  /** La persona la cambió con el asistente. */
  swapped?: boolean;
  prep?: string;
  note?: string;
  /** Comida de una minuta guardada (fase C2): datos de la versión. */
  persisted?: {
    planId: string;
    version: number;
    idx: number;
    label: string;
    locked: boolean;
    recipeId: string | null;
    instructions: string[];
    minutes: number | null;
    activeMinutes: number | null;
    difficulty: string | null;
    portable: boolean;
  };
};

export type PlanDay = {
  date: string; // ISO
  weekday: string;
  short: string;
  type: DayType;
  target: Macros;
  trainings: Training[];
  meals: PlannedMeal[];
  /** Avisos del motor de restricciones (comida sin alternativa compatible, etc.). */
  notices?: string[];
  /** Día de una minuta guardada (fase C2). */
  persisted?: { planId: string; version: number; status: "ok" | "aviso" };
};

// Objetivos por tipo de día. La suma 4P+4C+9G cuadra con la energía dentro de ±2 % (ver core/nutrition.test.ts).
// Valores de demostración (borrador hasta validación nutricional, D9). Doble sesión usa el objetivo de día intenso.
export const TARGETS: Record<DayType, Macros> = {
  descanso: { kcal: 1930, protein: 150, carbs: 212, fat: 54 },
  recuperacion: { kcal: 1930, protein: 150, carbs: 212, fat: 54 },
  fuerza: { kcal: 2160, protein: 150, carbs: 265, fat: 56 },
  aerobico: { kcal: 2430, protein: 150, carbs: 335, fat: 55 },
  intenso: { kcal: 2620, protein: 150, carbs: 375, fat: 58 },
  doble: { kcal: 2620, protein: 150, carbs: 375, fat: 58 },
  prolongado: { kcal: 2900, protein: 150, carbs: 440, fat: 60 },
  competencia: { kcal: 2900, protein: 150, carbs: 440, fat: 60 },
};

const breakfastOats = (oats = 70): PlannedMeal => ({
  id: "",
  slot: "Desayuno",
  time: "08:00",
  title: "Avena con plátano y nueces",
  items: [
    { foodId: "avena", grams: oats },
    { foodId: "leche", grams: 250 },
    { foodId: "platano", grams: 120 },
    { foodId: "nueces", grams: 15 },
  ],
});

const breakfastEggs = (): PlannedMeal => ({
  id: "",
  slot: "Desayuno",
  time: "08:00",
  title: "Marraqueta con huevo y palta",
  items: [
    { foodId: "marraqueta", grams: 100 },
    { foodId: "huevo", grams: 110 },
    { foodId: "palta", grams: 70 },
  ],
});

const snackYogurt = (time = "11:00"): PlannedMeal => ({
  id: "",
  slot: "Colación",
  time,
  title: "Yogur griego con manzana",
  items: [
    { foodId: "yogur", grams: 170 },
    { foodId: "manzana", grams: 150 },
  ],
});

const lunchChicken = (rice = 200): PlannedMeal => ({
  id: "",
  slot: "Almuerzo",
  time: "13:30",
  title: "Pollo con arroz y ensalada chilena",
  prep: "Pollo y arroz del meal prep del domingo",
  items: [
    { foodId: "pollo", grams: 170 },
    { foodId: "arroz", grams: rice },
    { foodId: "ensalada", grams: 150 },
    { foodId: "palta", grams: 40 },
    { foodId: "aceite", grams: 5 },
  ],
});

const lunchPorotos = (): PlannedMeal => ({
  id: "",
  slot: "Almuerzo",
  time: "13:30",
  title: "Porotos con riendas y ensalada",
  items: [
    { foodId: "porotos", grams: 400 },
    { foodId: "ensalada", grams: 150 },
    { foodId: "carne", grams: 80 },
  ],
});

const lunchLentejas = (): PlannedMeal => ({
  id: "",
  slot: "Almuerzo",
  time: "13:30",
  title: "Lentejas con huevo y ensalada",
  prep: "Lentejas del meal prep",
  items: [
    { foodId: "lentejas", grams: 350 },
    { foodId: "huevo", grams: 55 },
    { foodId: "ensalada", grams: 150 },
    { foodId: "pollo", grams: 90 },
  ],
});

const preWorkout = (): PlannedMeal => ({
  id: "",
  slot: "Pre-entreno",
  time: "17:30",
  title: "Sándwich integral de pavo y plátano",
  items: [
    { foodId: "pan_integral", grams: 70 },
    { foodId: "pavo", grams: 50 },
    { foodId: "platano", grams: 120 },
  ],
});

const onceSimple = (): PlannedMeal => ({
  id: "",
  slot: "Once",
  time: "18:00",
  title: "Pan integral con quesillo",
  items: [
    { foodId: "pan_integral", grams: 60 },
    { foodId: "queso", grams: 40 },
  ],
});

const dinnerSalmon = (papa = 250): PlannedMeal => ({
  id: "",
  slot: "Cena",
  time: "20:45",
  title: "Salmón con papas y brócoli",
  items: [
    { foodId: "salmon", grams: 130 },
    { foodId: "papa", grams: papa },
    { foodId: "brocoli", grams: 120 },
  ],
});

const dinnerPasta = (pasta = 260): PlannedMeal => ({
  id: "",
  slot: "Cena",
  time: "20:30",
  title: "Fideos con salsa de tomate y posta",
  items: [
    { foodId: "fideos", grams: pasta },
    { foodId: "salsa_tomate", grams: 120 },
    { foodId: "carne", grams: 120 },
    { foodId: "aceite", grams: 8 },
  ],
});

const dinnerQuinoa = (): PlannedMeal => ({
  id: "",
  slot: "Cena",
  time: "20:00",
  title: "Pollo con quinoa y brócoli",
  items: [
    { foodId: "pollo", grams: 150 },
    { foodId: "quinoa", grams: 150 },
    { foodId: "brocoli", grams: 150 },
    { foodId: "aceite", grams: 8 },
  ],
});

const postSnack = (): PlannedMeal => ({
  id: "",
  slot: "Colación",
  time: "Post",
  title: "Recuperación: yogur griego con plátano",
  items: [
    { foodId: "yogur", grams: 170 },
    { foodId: "platano", grams: 120 },
  ],
});

const duringRide = (): PlannedMeal => ({
  id: "",
  slot: "Durante",
  time: "En ruta",
  title: "Hidratación y carbohidratos en ruta",
  note: "500 ml de bebida isotónica por hora",
  items: [{ foodId: "bebida_isotonica", grams: 1000 }],
});

const toMin = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/**
 * Ubica las comidas deportivas según la sesión real: pre-entreno 90 min antes, recuperación 30 min después,
 * y la alimentación "durante" calculada con la duración (g de carbohidratos por hora). Luego ordena por hora.
 */
function timeAround(meals: PlannedMeal[], trainings: Training[]): PlannedMeal[] {
  const main = [...trainings].filter((t) => familyOf(t.sport) !== "bajo impacto").sort((a, b) => b.durationMin - a.durationMin)[0];
  const start = main ? toMin(main.time) : null;
  const out = meals.map((m) => {
    if (!main) return m;
    if (m.slot === "Pre-entreno" && start !== null) {
      // Entrenando temprano, el pre-entreno pasa a ser después: no hay tiempo de digerir un sándwich.
      return start < 9 * 60 ? { ...m, slot: "Colación" as const, time: hhmm(start + main.durationMin + 30), title: m.title, note: "Entrenas temprano: antes, solo el plátano; el resto después." } : { ...m, time: hhmm(Math.max(0, start - 90)) };
    }
    if (m.time === "Post" && start !== null) return { ...m, time: hhmm(start + main.durationMin + 30) };
    if (m.slot === "Durante") {
      const h = main.durationMin / 60;
      const carbs = Math.round(carbsPerHour(main) * h);
      const iso = Math.round((500 * h) / 50) * 50; // 30 g/h desde la bebida
      // Fase C2: el gel de demostración (sin fuente) ya no se recomienda. Si la bebida no alcanza, se dice cuánto falta.
      const missing = Math.max(0, Math.round(carbs - iso * 0.06));
      return {
        ...m,
        time: start !== null ? hhmm(start) : "En ruta",
        title: `Durante ${main.sport.toLowerCase()} (${main.durationMin} min)`,
        note: `${carbs} g de carbohidratos: ${iso} ml de bebida isotónica desde los 20–30 min${missing >= 15 ? `; faltan unos ${missing} g que puedes cubrir con alimentos que ya hayas probado entrenando (plátano, pan con miel)` : ""}.`,
        items: [{ foodId: "bebida_isotonica", grams: iso }],
      };
    }
    return m;
  });
  return out.every((m) => toMin(m.time) !== null) ? out.sort((a, b) => toMin(a.time)! - toMin(b.time)!) : out;
}

/**
 * Objetivo del día. Para sesiones de resistencia de más de 2,5 h (base de TARGETS.prolongado), los carbohidratos
 * extra que se consumen durante la sesión se suman al objetivo: 4 h en bicicleta no puede tener el mismo objetivo que 2 h.
 */
export function targetFor(type: DayType, trainings: Training[], targets: Record<DayType, Macros> = TARGETS): Macros {
  const base = targets[type];
  if (type !== "prolongado" && type !== "competencia") return base;
  const extra = trainings
    .filter((t) => familyOf(t.sport) === "resistencia")
    .reduce((a, t) => a + Math.max(0, carbsPerHour(t) * (t.durationMin / 60) - 150), 0);
  const carbs = Math.round(extra / 5) * 5;
  return carbs ? { ...base, carbs: base.carbs + carbs, kcal: base.kcal + carbs * 4 } : base;
}

/** Ajusta las porciones de la minuta para que el día calce con su objetivo (fuente única para todas las pantallas). */
function fitMenu(meals: PlannedMeal[], target: Macros): PlannedMeal[] {
  const flat = meals.flatMap((m) => m.items.map((it) => ({ food: food(it.foodId), grams: it.grams, fixed: m.slot === "Durante" })));
  const grams = fitPortions(flat, target);
  let k = 0;
  return meals.map((m) => ({ ...m, items: m.items.map((it) => ({ ...it, grams: grams[k++] })) }));
}

// Minutas de demostración por tipo de día. En la Fase 6 las arma el generador heurístico.
function menuFor(type: DayType, variant: number): PlannedMeal[] {
  switch (type) {
    case "fuerza":
      return [breakfastOats(60), snackYogurt(), lunchChicken(170), preWorkout(), dinnerSalmon(200)];
    case "aerobico":
      return variant % 2
        ? [breakfastOats(90), snackYogurt(), lunchPorotos(), onceSimple(), dinnerPasta(300)]
        : [breakfastOats(90), snackYogurt(), lunchChicken(200), onceSimple(), dinnerPasta(280)];
    case "intenso":
    case "doble":
      return [breakfastOats(90), snackYogurt(), lunchPorotos(), onceSimple(), postSnack(), dinnerPasta(300)];
    case "prolongado":
    case "competencia":
      return [breakfastOats(120), duringRide(), lunchChicken(280), onceSimple(), dinnerPasta(320)];
    default:
      return variant % 2
        ? [breakfastEggs(), snackYogurt(), lunchLentejas(), dinnerQuinoa()]
        : [breakfastEggs(), snackYogurt(), lunchPorotos(), dinnerQuinoa()];
  }
}

/** Fecha de hoy en la zona de la app (America/Santiago por defecto). Se calcula en cada llamada, nunca al iniciar. */
export function todayIso(now = new Date()): string {
  return localDate(now);
}

/** Lunes a domingo de la semana que contiene la fecha. */
export function weekOf(date: string): string[] {
  const d = new Date(`${date}T12:00:00Z`);
  const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86400000);
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getTime() + i * 86400000).toISOString().slice(0, 10));
}

export { daysBetween };

const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** Construye el día. `overrides` = comidas que la persona cambió (ya ajustadas por el sistema a los mismos macros). */
export function buildDay(
  date: string,
  all: Training[],
  overrides: Record<string, PlannedMeal> = {},
  targets: Record<DayType, Macros> = TARGETS,
  rules: FoodRules = NO_RULES,
): PlanDay {
  const trainings = all.filter((t) => t.date === date).sort((a, b) => a.time.localeCompare(b.time));
  const type = dayTypeFor(trainings);
  const d = new Date(`${date}T12:00:00Z`);
  const weekday = WEEKDAYS[d.getUTCDay()];
  const target = targetFor(type, trainings, targets);
  const { meals: safe, notices } = applyRules(timeAround(menuFor(type, d.getUTCDate()), trainings), rules);
  const menu = fitMenu(safe, target);
  // Con restricciones, la minuta de demostración puede no alcanzar la proteína: se dice en vez de esconderlo.
  if (safe !== undefined && notices.length + Object.keys(rules.blocked).length > 0) {
    const protein = menu.flatMap((m) => m.items).reduce((a, it) => a + (food(it.foodId).per100.protein * it.grams) / 100, 0);
    if (protein < target.protein * 0.8)
      notices.push(
        `Con tus restricciones, la minuta de este día llega a unos ${Math.round(protein)} g de proteína de ${target.protein} g. Estamos ampliando el catálogo; mientras, conversa con un profesional cómo completarla.`,
      );
  }
  const meals = menu.map((m, i) => {
    const meal: PlannedMeal = { ...m, id: `${date}-${type}-${i}` };
    const ov = overrides[meal.id];
    // Un cambio guardado antes de declarar una alergia o restricción no se muestra si ya no es compatible.
    if (ov && itemsProblem(ov.items, rules).ok)
      Object.assign(meal, { title: ov.title, items: ov.items, note: ov.note, prep: undefined, swapped: true });
    return meal;
  });
  return { date, weekday, short: weekday.slice(0, 3), type, target, trainings, meals, ...(notices.length ? { notices } : {}) };
}

/** Todas las versiones de cada momento del día (base y alternativas): candidatas para respetar restricciones. */
function alternativesFor(slot: PlannedMeal["slot"]) {
  const base = [breakfastOats(), breakfastEggs(), snackYogurt(), lunchChicken(), lunchPorotos(), lunchLentejas(), onceSimple(), dinnerSalmon(), dinnerPasta(), dinnerQuinoa(), postSnack()]
    .filter((m) => m.slot === slot)
    .map(({ title, items }) => ({ title, items }));
  return [...(SWAPS[slot] ?? []), ...base];
}

/** Pasa la minuta por el motor de restricciones: nada bloqueado llega a la pantalla (SEG-01). */
function applyRules(menu: PlannedMeal[], rules: FoodRules): { meals: PlannedMeal[]; notices: string[] } {
  const notices: string[] = [];
  const meals: PlannedMeal[] = [];
  for (const m of menu) {
    const ok = compatibleMeal(m, alternativesFor(m.slot), rules, (id) => food(id).name);
    if (ok) {
      const { adapted: _adapted, ...meal } = ok;
      if (meal.items === m.items) meals.push(meal);
      // En ruta: sin geles por alergia, la nota lo dice en vez de recomendar algo que no se puede.
      else if (m.slot === "Durante") meals.push({ ...meal, title: m.title, note: `${meal.note} Solo bebida isotónica; consulta qué geles o alimentos te sirven para cubrir los carbohidratos.` });
      else meals.push({ ...meal, prep: undefined });
    } else notices.push(`No encontramos una alternativa compatible con tus restricciones para ${m.slot.toLowerCase()}. Cuéntanos qué sueles comer y la agregamos.`);
  }
  return { meals, notices };
}

/** Cada cuenta parte sin entrenamientos: todos los días son de descanso hasta que la persona agrega uno. */
export const SEED_TRAININGS: Training[] = [];
