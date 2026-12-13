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

export const GOALS: Goal[] = ["Bajar grasa", "Ganar músculo", "Rendir en mi deporte", "Comer mejor"];

/** Condiciones de salud que se pueden marcar en la anamnesis. */
export const HEALTH_OPTIONS = [
  "Diabetes",
  "Hipertensión",
  "Enfermedad renal",
  "Embarazo o lactancia",
  "Trastorno alimentario (actual o pasado)",
] as const;

export const bmiOf = (p: Pick<BodyProfile, "heightCm" | "weightKg">) => p.weightKg / (p.heightCm / 100) ** 2;

export type Safety = {
  /** No se calcula déficit de energía (objetivo como mínimo de mantención). */
  noDeficit: boolean;
  /**
   * No se genera ningún plan calórico ni objetivo de macronutrientes automático: la situación requiere supervisión
   * profesional (embarazo o lactancia, trastorno alimentario, enfermedad renal). El diario sigue funcionando.
   */
  planBlocked: boolean;
  /** Avisos para la persona: qué se limitó y por qué consultar a un profesional. */
  notices: string[];
};

/** Texto único para la derivación cuando el plan automático está bloqueado. */
export const PLAN_BLOCKED_TEXT =
  "Por tu situación de salud, eat4fun no calcula un plan ni objetivos de calorías o proteínas automáticos. Tus objetivos los debe definir tu médico o nutricionista. Puedes seguir registrando lo que comes y tomas.";

/**
 * Reglas de seguridad nutricional (SEG-10). BORRADOR para revisión profesional: no se generan objetivos
 * restrictivos automáticos en situaciones de riesgo y se deriva a un profesional. No diagnostica ni indica
 * medicamentos. Los menores de 18 ya quedan fuera en profileProblem.
 */
export function safetyFor(p: Pick<BodyProfile, "heightCm" | "weightKg" | "goal" | "health">): Safety {
  const notices: string[] = [];
  let noDeficit = false;
  let planBlocked = false;
  const health = p.health ?? [];
  const bmi = bmiOf(p);
  if (bmi < 18.5) {
    noDeficit = true;
    notices.push(
      p.goal === "Bajar grasa"
        ? "Tu peso está bajo el rango saludable para tu estatura, así que no calculamos un déficit para bajar grasa. Conversa tu objetivo con un profesional de la salud."
        : "Tu peso está bajo el rango saludable para tu estatura: no calculamos déficit de energía.",
    );
  }
  // Situaciones que requieren supervisión profesional: sin plan calórico automático (fase B, corrección de la A).
  if (health.includes("Embarazo o lactancia")) {
    planBlocked = true;
    notices.push("En embarazo o lactancia tus requerimientos los debe definir tu equipo de salud: no calculamos un plan automático.");
  }
  if (health.includes("Trastorno alimentario (actual o pasado)")) {
    planBlocked = true;
    notices.push("Como marcaste un trastorno alimentario, no calculamos metas de calorías. Te recomendamos seguir tu alimentación con un profesional.");
  }
  if (health.includes("Enfermedad renal")) {
    planBlocked = true;
    notices.push("Con enfermedad renal la proteína, la energía y otros nutrientes deben indicarlos tu médico o nutricionista: no calculamos objetivos automáticos.");
  }
  if (planBlocked) noDeficit = true;
  if (!planBlocked && (health.includes("Diabetes") || health.includes("Hipertensión")))
    notices.push("Marcaste una condición de salud. Estos números son generales: revísalos con tu médico o nutricionista antes de seguirlos.");
  return { noDeficit, planBlocked, notices };
}

/**
 * Objetivos para mostrar y usar: null si el perfil está incompleto o si la situación de salud bloquea el plan
 * automático. Ninguna pantalla ni el asistente reemplaza ese null por valores de ejemplo.
 */
export function targetsFor(p: BodyProfile | null | undefined, today: string): Record<DayType, Macros> | null {
  if (!p || profileProblem(p, today)) return null;
  if (safetyFor(p).planBlocked) return null;
  return computeTargets(p, today);
}

const LIMITS = { name: 80, text: 300, list: 20, item: 60 };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const strList = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, LIMITS.list).map((x) => x.slice(0, LIMITS.item)) : [];

/**
 * Validación del perfil en el servidor (P0-3). Devuelve el perfil limpio o el problema en palabras.
 * Lo mínimo para calcular es obligatorio; lo demás se normaliza con límites de tamaño.
 */
export function sanitizeBody(input: unknown, today: string): { body: BodyProfile } | { problem: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { problem: "Perfil no válido." };
  const v = input as Record<string, unknown>;
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : NaN);
  const comp = v.competition as Record<string, unknown> | null | undefined;
  const body: BodyProfile = {
    name: str(v.name, LIMITS.name).trim(),
    birthDate: str(v.birthDate, 10),
    sex: v.sex === "femenino" ? "femenino" : v.sex === "masculino" ? "masculino" : ("" as Sex),
    heightCm: Math.round(num(v.heightCm)),
    weightKg: Math.round(num(v.weightKg) * 10) / 10,
    goal: GOALS.includes(v.goal as Goal) ? (v.goal as Goal) : ("" as Goal),
    sports: strList(v.sports),
    restrictions: strList(v.restrictions),
    allergies: str(v.allergies, LIMITS.text).trim(),
    dislikes: str(v.dislikes, LIMITS.text).trim(),
    mealsPerDay: str(v.mealsPerDay, 2).replace(/\D/g, "") || "4",
    health: strList(v.health).filter((h) => (HEALTH_OPTIONS as readonly string[]).includes(h)),
    competition:
      comp && typeof comp === "object" && /^\d{4}-\d{2}-\d{2}$/.test(str(comp.date, 10)) && num(comp.expectedMin) > 0
        ? { name: str(comp.name, LIMITS.name) || "Competencia", date: str(comp.date, 10), expectedMin: Math.min(2000, Math.round(num(comp.expectedMin))) }
        : null,
    updatedAt: str(v.updatedAt, 40) || new Date().toISOString(),
  };
  if (!body.goal) return { problem: "Elige tu objetivo." };
  const problem = profileProblem(body, today);
  return problem ? { problem } : { body };
}

export function computeTargets(p: BodyProfile, today: string): Record<DayType, Macros> {
  const rest = restingKcal(p, today);
  const safety = safetyFor(p);
  const goalFactor = safety.noDeficit ? Math.max(1, GOAL_FACTOR[p.goal]) : GOAL_FACTOR[p.goal];
  const protein = r5(p.weightKg * (p.goal === "Bajar grasa" && !safety.noDeficit ? 2 : 1.8));
  const out = {} as Record<DayType, Macros>;
  for (const type of Object.keys(DAY_FACTOR) as DayType[]) {
    // Con déficit, la energía nunca baja del gasto en reposo estimado (no es la única protección: ver safetyFor).
    const kcal = Math.max(rest * DAY_FACTOR[type] * goalFactor, goalFactor < 1 ? rest * 1.1 : 0);
    const fat = Math.max(Math.round(p.weightKg * 0.9), Math.round((kcal * 0.2) / 9));
    const carbs = Math.max(r5(p.weightKg * 2), r5((kcal - protein * 4 - fat * 9) / 4));
    out[type] = { kcal: protein * 4 + carbs * 4 + fat * 9, protein, carbs, fat };
  }
  return out;
}
