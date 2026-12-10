// Motor nutricional — núcleo puro (sin BD, sin IA).
// En la Fase 1 solo cubre lo que el prototipo necesita mostrar: sumar ítems desde el catálogo
// y verificar que los macros de un objetivo cuadren con su energía.

export type Macros = { kcal: number; protein: number; carbs: number; fat: number };

export type Food = {
  id: string;
  name: string;
  /** Valores por 100 g (o 100 ml). En la Fase 1 son aproximaciones de demostración, no datos verificados. */
  per100: Macros;
  /** Porción habitual en gramos, usada como sugerencia inicial. */
  usualPortion: number;
  unit?: "g" | "ml";
};

export type DayType =
  | "descanso"
  | "fuerza"
  | "aerobico"
  | "intenso"
  | "prolongado"
  | "doble"
  | "competencia"
  | "recuperacion";

export const DAY_TYPE_LABEL: Record<DayType, string> = {
  descanso: "Descanso",
  fuerza: "Fuerza",
  aerobico: "Aeróbico",
  intenso: "Intenso",
  prolongado: "Prolongado",
  doble: "Doble sesión",
  competencia: "Competencia",
  recuperacion: "Recuperación",
};

export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

/** Energía calculada desde macros (Atwater 4/4/9). */
export function energyFromMacros(m: Pick<Macros, "protein" | "carbs" | "fat">): number {
  return m.protein * 4 + m.carbs * 4 + m.fat * 9;
}

/**
 * Macros de una porción. La energía se calcula siempre con Atwater (4/4/9) desde los macros, igual que los
 * objetivos: así kcal y macros cuadran en todas las pantallas (ADR-007). La kcal de la etiqueta se usa solo
 * para validar coherencia (`labelEnergyIsCoherent`).
 */
export function macrosFor(food: Food, grams: number): Macros {
  const f = grams / 100;
  const protein = food.per100.protein * f;
  const carbs = food.per100.carbs * f;
  const fat = food.per100.fat * f;
  return { kcal: energyFromMacros({ protein, carbs, fat }), protein, carbs, fat };
}

export function sumMacros(list: Macros[]): Macros {
  return list.reduce(
    (a, b) => ({
      kcal: a.kcal + b.kcal,
      protein: a.protein + b.protein,
      carbs: a.carbs + b.carbs,
      fat: a.fat + b.fat,
    }),
    ZERO,
  );
}

export function roundMacros(m: Macros): Macros {
  return {
    kcal: Math.round(m.kcal),
    protein: Math.round(m.protein),
    carbs: Math.round(m.carbs),
    fat: Math.round(m.fat),
  };
}

/**
 * Regla de factibilidad de la propuesta: la suma de macros debe quedar dentro de ±2 % de la energía objetivo.
 * Es la verificación que detectó el error de la v0.1 (1.930 kcal vs ≈2.194 kcal).
 */
export function isFeasible(target: Macros, tolerance = 0.02): boolean {
  const fromMacros = energyFromMacros(target);
  return Math.abs(fromMacros - target.kcal) <= target.kcal * tolerance;
}

/** Validación de etiquetas: energía declarada vs 4P+4C+9G dentro de ±15 %. */
export function labelEnergyIsCoherent(declared: Macros, tolerance = 0.15): boolean {
  const fromMacros = energyFromMacros(declared);
  return Math.abs(fromMacros - declared.kcal) <= declared.kcal * tolerance;
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString("es-CL");
}
