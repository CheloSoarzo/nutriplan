// DATOS FICTICIOS de demostración. Ninguna persona, evaluación ni alumno es real.

export const DEMO_USER = {
  name: "Matías",
  nickname: "Mati",
  age: 34,
  heightCm: 178,
  weightKg: 81.0,
  goal: "Bajar grasa manteniendo músculo",
  gym: "Templo M",
  plan: "Prueba gratuita · quedan 9 días",
};

export type Activity = {
  id: string;
  date: string;
  sport: string;
  family: "fuerza" | "resistencia" | "mixto" | "bajo impacto";
  title: string;
  durationMin: number;
  distanceKm?: number;
  elevationM?: number;
  avgHr?: number;
  rpe?: number;
  source: "Manual" | "Archivo FIT" | "Polar (simulado)" | "Garmin (simulado)";
  dedupedFrom?: string[];
  reportedKcal?: number;
};

export const ACTIVITIES: Activity[] = [
  {
    id: "a1",
    date: "2026-12-07",
    sport: "Pesas",
    family: "fuerza",
    title: "Tren inferior",
    durationMin: 62,
    rpe: 8,
    source: "Manual",
  },
  {
    id: "a2",
    date: "2026-12-08",
    sport: "Natación",
    family: "resistencia",
    title: "Piscina · 2.000 m",
    durationMin: 45,
    distanceKm: 2,
    avgHr: 138,
    rpe: 6,
    source: "Polar (simulado)",
    reportedKcal: 520,
  },
  {
    id: "a3",
    date: "2026-12-05",
    sport: "Ciclismo",
    family: "resistencia",
    title: "Ruta costera",
    durationMin: 128,
    distanceKm: 58.4,
    elevationM: 540,
    avgHr: 142,
    rpe: 7,
    source: "Archivo FIT",
    dedupedFrom: ["Archivo FIT", "Garmin (simulado)"],
    reportedKcal: 1480,
  },
];

export const COMPETITION = {
  name: "Triatlón sprint de la costa (evento ficticio)",
  date: "2027-01-17",
  daysLeft: 38,
  priority: "A",
};

export type { BodyEval } from "@/core/body";
import type { BodyEval, Measurement } from "@/core/body";

// Evaluaciones de bioimpedancia ficticias (formato genérico, no es un informe Kinegun real).
export const BODY_EVALS: BodyEval[] = [
  { date: "2026-09-02", weightKg: 84.6, fatPct: 24.3, muscleKg: 36.0, visceral: 10, waterPct: 54.1 },
  { date: "2026-10-01", weightKg: 83.1, fatPct: 23.2, muscleKg: 36.3, visceral: 9, waterPct: 54.8 },
  { date: "2026-11-03", weightKg: 82.0, fatPct: 22.1, muscleKg: 36.6, visceral: 9, waterPct: 55.3 },
  { date: "2026-12-01", weightKg: 81.0, fatPct: 21.2, muscleKg: 36.8, visceral: 8, waterPct: 55.9 },
];

// Medidas antropométricas ficticias para el prototipo.
export const MEASUREMENTS: Measurement[] = [
  { date: "2026-09-02", weightKg: 84.6, heightCm: 178, waistCm: 94, hipCm: 102, neckCm: 40, armCm: 34, thighCm: 58 },
  { date: "2026-12-01", weightKg: 81.0, heightCm: 178, waistCm: 89, hipCm: 100, neckCm: 39, armCm: 34.5, thighCm: 57 },
];

export const WEIGHT_LOG = [
  { date: "2026-11-09", kg: 82.4 },
  { date: "2026-11-16", kg: 82.0 },
  { date: "2026-11-23", kg: 81.7 },
  { date: "2026-11-30", kg: 81.2 },
  { date: "2026-12-07", kg: 81.0 },
];

export const ADHERENCE = { week: 86, streakDays: 12, mealsLogged: 31, mealsPlanned: 36 };

export type ShoppingItem = { id: string; name: string; qty: string; aisle: string; done?: boolean; fromPantry?: boolean; prep?: boolean };

export const SHOPPING: ShoppingItem[] = [
  { id: "s1", name: "Pechuga de pollo", qty: "1,6 kg", aisle: "Carnes y pescados", prep: true },
  { id: "s2", name: "Salmón", qty: "520 g", aisle: "Carnes y pescados" },
  { id: "s3", name: "Posta negra", qty: "600 g", aisle: "Carnes y pescados", done: true },
  { id: "s4", name: "Plátanos", qty: "8 unidades", aisle: "Frutas y verduras" },
  { id: "s5", name: "Manzanas", qty: "6 unidades", aisle: "Frutas y verduras" },
  { id: "s6", name: "Paltas", qty: "4 unidades", aisle: "Frutas y verduras", done: true },
  { id: "s7", name: "Tomates", qty: "1 kg", aisle: "Frutas y verduras" },
  { id: "s8", name: "Brócoli", qty: "2 unidades", aisle: "Frutas y verduras" },
  { id: "s9", name: "Papas", qty: "1,5 kg", aisle: "Frutas y verduras" },
  { id: "s10", name: "Yogur griego natural", qty: "6 × 170 g", aisle: "Lácteos y huevos" },
  { id: "s11", name: "Leche descremada", qty: "2 L", aisle: "Lácteos y huevos" },
  { id: "s12", name: "Huevos", qty: "1 docena", aisle: "Lácteos y huevos", fromPantry: true },
  { id: "s13", name: "Avena", qty: "1 kg", aisle: "Despensa", fromPantry: true },
  { id: "s14", name: "Arroz", qty: "1 kg", aisle: "Despensa", prep: true },
  { id: "s15", name: "Lentejas", qty: "500 g", aisle: "Despensa", prep: true },
  { id: "s16", name: "Pan integral", qty: "1 bolsa", aisle: "Panadería" },
  { id: "s17", name: "Marraquetas", qty: "4 unidades", aisle: "Panadería" },
];

export type PrepTask = { id: string; step: string; minutes: number; parallel?: string; done?: boolean };

export const MEAL_PREP = {
  day: "Domingo 13 de diciembre",
  totalMin: 95,
  portions: 14,
  produces: [
    { name: "Pollo a la plancha", portions: 6, keeps: "3 días refrigerado · 3 meses congelado" },
    { name: "Arroz blanco", portions: 5, keeps: "3 días refrigerado" },
    { name: "Lentejas guisadas", portions: 3, keeps: "4 días refrigerado · 3 meses congelado" },
  ],
  tasks: [
    { id: "p1", step: "Poner a remojar y luego cocer las lentejas", minutes: 40, parallel: "Mientras: cortar el pollo" },
    { id: "p2", step: "Cocer 450 g de arroz crudo", minutes: 20, parallel: "Mientras: plancha del pollo" },
    { id: "p3", step: "Pollo a la plancha en tandas (1,1 kg)", minutes: 25 },
    { id: "p4", step: "Enfriar en menos de 2 horas antes de refrigerar", minutes: 10 },
    { id: "p5", step: "Porcionar y etiquetar con fecha", minutes: 10 },
  ] as PrepTask[],
};

export const PANTRY = [
  { name: "Huevos", level: "Medio" },
  { name: "Avena", level: "Queda poco" },
  { name: "Quinoa", level: "Lleno" },
  { name: "Aceite de oliva", level: "Medio" },
];

// Panel Templo M — cifras agregadas ficticias.
export const ORG = {
  name: "Templo M",
  city: "Viña del Mar",
  membersLinked: 64,
  activeSubscriptions: 41,
  evalsThisMonth: 37,
  evalsIncomeClp: 185000,
  upcoming: [
    { time: "09:30", who: "C. M.", what: "Evaluación de bioimpedancia", status: "Confirmada" },
    { time: "11:00", who: "J. P.", what: "Evaluación de bioimpedancia", status: "Confirmada" },
    { time: "18:30", who: "A. R.", what: "Control mensual", status: "Pendiente" },
  ],
  pending: [
    { who: "F. S.", what: "Aceptar vínculo con Templo M", since: "hace 2 días" },
    { who: "D. V.", what: "Autorizar carga de evaluación", since: "hoy" },
  ],
  groupStats: [
    { label: "Variación media de grasa (3 meses)", value: "−1,8 pts", n: 22 },
    { label: "Variación media de masa muscular", value: "+0,6 kg", n: 22 },
    { label: "Adherencia semanal media", value: "78 %", n: 41 },
    { label: "Grupo 60+ años", value: "Oculto · menos de 5", n: 3 },
  ],
};
