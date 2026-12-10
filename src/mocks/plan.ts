import type { DayType, Macros } from "@/core/nutrition";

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
  training?: { title: string; time: string; sport: string; duration: number; planned: boolean };
  meals: PlannedMeal[];
};

// Objetivos por tipo de día. La suma 4P+4C+9G cuadra con la energía dentro de ±2 % (ver core/nutrition.test.ts).
export const TARGETS: Record<"descanso" | "fuerza" | "aerobico" | "prolongado", Macros> = {
  descanso: { kcal: 1930, protein: 150, carbs: 212, fat: 54 },
  fuerza: { kcal: 2160, protein: 150, carbs: 265, fat: 56 },
  aerobico: { kcal: 2430, protein: 150, carbs: 335, fat: 55 },
  prolongado: { kcal: 2900, protein: 150, carbs: 440, fat: 60 },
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

function withIds(date: string, meals: PlannedMeal[]): PlannedMeal[] {
  return meals.map((m, i) => ({ ...m, id: `${date}-${i}` }));
}

export const TODAY = "2026-12-10";

export const WEEK: PlanDay[] = [
  {
    date: "2026-12-07",
    weekday: "Lunes",
    short: "Lun",
    type: "fuerza",
    target: TARGETS.fuerza,
    training: { title: "Pesas · tren inferior", time: "19:00", sport: "Pesas", duration: 60, planned: false },
    meals: withIds("2026-12-07", [breakfastOats(60), snackYogurt(), lunchChicken(170), preWorkout(), dinnerSalmon(200)]),
  },
  {
    date: "2026-12-08",
    weekday: "Martes",
    short: "Mar",
    type: "aerobico",
    target: TARGETS.aerobico,
    training: { title: "Natación · 2.000 m", time: "07:00", sport: "Natación", duration: 45, planned: false },
    meals: withIds("2026-12-08", [breakfastOats(90), snackYogurt(), lunchPorotos(), onceSimple(), dinnerPasta(300)]),
  },
  {
    date: "2026-12-09",
    weekday: "Miércoles",
    short: "Mié",
    type: "descanso",
    target: TARGETS.descanso,
    meals: withIds("2026-12-09", [breakfastEggs(), snackYogurt(), lunchLentejas(), dinnerQuinoa()]),
  },
  {
    date: "2026-12-10",
    weekday: "Jueves",
    short: "Jue",
    type: "fuerza",
    target: TARGETS.fuerza,
    training: { title: "Pesas · tren superior", time: "19:00", sport: "Pesas", duration: 60, planned: true },
    meals: withIds("2026-12-10", [
      { ...breakfastOats(60), status: "registrada", source: "texto" },
      { ...snackYogurt(), status: "registrada", source: "código" },
      { ...lunchChicken(170), status: "pendiente" },
      { ...preWorkout(), status: "proxima" },
      { ...dinnerSalmon(200), status: "proxima" },
    ]),
  },
  {
    date: "2026-12-11",
    weekday: "Viernes",
    short: "Vie",
    type: "aerobico",
    target: TARGETS.aerobico,
    training: { title: "Trote · 10 km", time: "07:00", sport: "Running", duration: 55, planned: true },
    meals: withIds("2026-12-11", [breakfastOats(90), snackYogurt(), lunchChicken(200), onceSimple(), dinnerPasta(280)]),
  },
  {
    date: "2026-12-12",
    weekday: "Sábado",
    short: "Sáb",
    type: "prolongado",
    target: TARGETS.prolongado,
    training: { title: "Ciclismo · 60 km", time: "08:00", sport: "Ciclismo", duration: 130, planned: true },
    meals: withIds("2026-12-12", [
      breakfastOats(120),
      {
        id: "",
        slot: "Durante",
        time: "09:00",
        title: "Hidratación y carbohidratos en ruta",
        note: "500 ml de bebida isotónica por hora y un gel a los 60 min",
        items: [
          { foodId: "bebida_isotonica", grams: 1000 },
          { foodId: "gel", grams: 40 },
        ],
      },
      lunchChicken(280),
      onceSimple(),
      { ...dinnerPasta(320), free: true, title: "Comida libre · pizza con amigos" },
    ]),
  },
  {
    date: "2026-12-13",
    weekday: "Domingo",
    short: "Dom",
    type: "descanso",
    target: TARGETS.descanso,
    meals: withIds("2026-12-13", [breakfastEggs(), snackYogurt(), lunchPorotos(), dinnerQuinoa()]),
  },
];

export function getDay(date: string): PlanDay {
  return WEEK.find((d) => d.date === date) ?? WEEK[3];
}
