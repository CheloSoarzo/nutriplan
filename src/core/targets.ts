// Objetivos diarios calculados con los datos de la persona (reemplaza los valores fijos de demostración).
// BORRADOR hasta la validación nutricional profesional (D9/D10): fórmulas estándar y conservadoras.
// - Gasto en reposo: Mifflin-St Jeor.
// - Factor por tipo de día (actividad cotidiana + entrenamiento típico de ese tipo de día).
// - Objetivo: bajar grasa -15 %, ganar músculo +8 %, resto mantención.
// - Proteína 1,8 g/kg (2,0 g/kg si baja grasa), grasa 0,9 g/kg (mínimo 20 % de la energía), resto carbohidratos.
import type { DayType, Macros } from "./nutrition";

export type Sex = "masculino" | "femenino";
export type Goal = "Bajar grasa" | "Ganar músculo" | "Rendir en mi deporte" | "Comer mejor";

export type BodyProfile = {
  name: string;
  birthDate: string; // ISO yyyy-mm-dd
  sex: Sex;
  heightCm: number;
  weightKg: number;
  goal: Goal;
  sports: string[];
  restrictions: string[];
  allergies: string;
  dislikes: string;
  mealsPerDay: string;
  health: string[];
  competition: { name: string; date: string; expectedMin: number } | null;
  updatedAt: string;
};

export const DAY_FACTOR: Record<DayType, number> = {
  descanso: 1.35,
  recuperacion: 1.4,
  fuerza: 1.5,
  aerobico: 1.6,
  intenso: 1.7,
  doble: 1.75,
  prolongado: 1.9,
  competencia: 1.9,
};

const GOAL_FACTOR: Record<Goal, number> = {
  "Bajar grasa": 0.85,
  "Ganar músculo": 1.08,
  "Rendir en mi deporte": 1,
  "Comer mejor": 1,
};

export function ageOn(birthDate: string, today: string): number {
  const [y, m, d] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

/** Valida lo mínimo para calcular. Devuelve el problema en palabras o null. */
export function profileProblem(p: Partial<BodyProfile>, today: string): string | null {
  if (!p.birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(p.birthDate)) return "Falta tu fecha de nacimiento.";
  const age = ageOn(p.birthDate, today);
  if (age < 18) return "eat4fun es solo para mayores de 18 años.";
  if (age > 100) return "Revisa tu fecha de nacimiento.";
  if (!p.heightCm || p.heightCm < 120 || p.heightCm > 230) return "Revisa tu estatura (en centímetros).";
  if (!p.weightKg || p.weightKg < 35 || p.weightKg > 250) return "Revisa tu peso (en kilos).";
  if (p.sex !== "masculino" && p.sex !== "femenino") return "Elige el sexo para los cálculos.";
  return null;
}

export function restingKcal(p: Pick<BodyProfile, "sex" | "heightCm" | "weightKg" | "birthDate">, today: string) {
  const age = ageOn(p.birthDate, today);
  return 10 * p.weightKg + 6.25 * p.heightCm - 5 * age + (p.sex === "masculino" ? 5 : -161);
}

const r5 = (n: number) => Math.round(n / 5) * 5;

export function computeTargets(p: BodyProfile, today: string): Record<DayType, Macros> {
  const rest = restingKcal(p, today);
  const protein = r5(p.weightKg * (p.goal === "Bajar grasa" ? 2 : 1.8));
  const out = {} as Record<DayType, Macros>;
  for (const type of Object.keys(DAY_FACTOR) as DayType[]) {
    const kcal = rest * DAY_FACTOR[type] * GOAL_FACTOR[p.goal];
    const fat = Math.max(Math.round(p.weightKg * 0.9), Math.round((kcal * 0.2) / 9));
    const carbs = Math.max(r5(p.weightKg * 2), r5((kcal - protein * 4 - fat * 9) / 4));
    out[type] = { kcal: protein * 4 + carbs * 4 + fat * 9, protein, carbs, fat };
  }
  return out;
}
