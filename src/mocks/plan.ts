import type { DayType, Macros } from "@/core/nutrition";
import { dayTypeFor, type Training } from "@/core/day-type";

// DATOS FICTICIOS de demostración. Semana del lunes 7 al domingo 13 de diciembre de 2026.

export type MealItem = { foodId: string; grams: number };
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
  prep?: string;
  note?: string;
};

export type PlanDay = {
  date: string; // ISO
  weekday: string;
  short: string;
  type: DayType;
  target: Macros;
  trainings: Training[];
  meals: PlannedMeal[];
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
  note: "500 ml de bebida isotónica por hora y un gel a los 60 min",
  items: [
    { foodId: "bebida_isotonica", grams: 1000 },
    { foodId: "gel", grams: 40 },
  ],
});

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

export const TODAY = "2026-12-10";

const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** Semana visible en la minuta: lunes 7 a domingo 13 de diciembre de 2026. */
export const WEEK_DATES = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"];

export function buildDay(date: string, all: Training[]): PlanDay {
  const trainings = all.filter((t) => t.date === date).sort((a, b) => a.time.localeCompare(b.time));
  const type = dayTypeFor(trainings);
  const d = new Date(`${date}T12:00:00Z`);
  const weekday = WEEKDAYS[d.getUTCDay()];
  const meals = menuFor(type, d.getUTCDate()).map((m, i) => {
    const meal: PlannedMeal = { ...m, id: `${date}-${type}-${i}` };
    // Comida libre fija del sábado en la noche (atributo de la comida planificada, D5).
    if (d.getUTCDay() === 6 && m.slot === "Cena") Object.assign(meal, { free: true, title: "Comida libre · pizza con amigos" });
    if (date === TODAY) {
      if (i < 2) Object.assign(meal, { status: "registrada", source: i === 0 ? "texto" : "código" });
      else if (m.slot === "Almuerzo") meal.status = "pendiente";
      else meal.status = "proxima";
    }
    return meal;
  });
  return { date, weekday, short: weekday.slice(0, 3), type, target: TARGETS[type], trainings, meals };
}

/** Entrenamientos con los que parte el prototipo: solo los ya realizados esta semana. Todo lo demás es descanso. */
export const SEED_TRAININGS: Training[] = [
  { id: "t1", date: "2026-12-07", sport: "Pesas", time: "19:00", durationMin: 62, rpe: 8, done: true, source: "Manual" },
  { id: "t2", date: "2026-12-08", sport: "Natación", time: "07:00", durationMin: 45, distanceKm: 2, rpe: 6, done: true, source: "Polar (simulado)" },
];
