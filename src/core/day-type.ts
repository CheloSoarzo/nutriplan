// Tipo de día según los entrenamientos que la persona agrega.
// Regla pedida por Chelo (10/12/2026): todo día es de DESCANSO por defecto;
// solo cambia cuando el usuario registra o planifica un entrenamiento para ese día.

import type { DayType } from "./nutrition";

export type SportFamily = "fuerza" | "resistencia" | "mixto" | "bajo impacto";

export const SPORTS: { name: string; family: SportFamily }[] = [
  { name: "Pesas", family: "fuerza" },
  { name: "Funcional", family: "fuerza" },
  { name: "Calistenia", family: "fuerza" },
  { name: "Running", family: "resistencia" },
  { name: "Trail", family: "resistencia" },
  { name: "Ciclismo", family: "resistencia" },
  { name: "Rodillo", family: "resistencia" },
  { name: "Natación", family: "resistencia" },
  { name: "Remo", family: "resistencia" },
  { name: "Fútbol", family: "mixto" },
  { name: "Tenis / pádel", family: "mixto" },
  { name: "Artes marciales", family: "mixto" },
  { name: "Caminata", family: "bajo impacto" },
  { name: "Yoga / movilidad", family: "bajo impacto" },
];

export function familyOf(sport: string): SportFamily {
  return SPORTS.find((s) => s.name === sport)?.family ?? "mixto";
}

export type Training = {
  id: string;
  date: string; // ISO
  sport: string;
  time: string;
  durationMin: number;
  distanceKm?: number;
  rpe?: number;
  done: boolean;
  source?: string;
  title?: string;
  avgHr?: number;
  elevationM?: number;
  /** Kcal que informa el reloj: solo referencia, no se suman al plan. */
  reportedKcal?: number;
  dedupedFrom?: string[];
  /** Es una competencia (no un entrenamiento). */
  competition?: boolean;
};

/** Umbral de sesión prolongada de resistencia, en minutos. Borrador hasta validación nutricional (D9). */
export const PROLONGED_MIN = 90;

export function dayTypeFor(trainings: Training[]): DayType {
  // Caminata y movilidad no cambian el día: siguen siendo descanso.
  const relevant = trainings.filter((t) => familyOf(t.sport) !== "bajo impacto");
  if (relevant.length === 0) return "descanso";
  if (relevant.some((t) => t.competition)) return "competencia";
  if (relevant.length >= 2) return "doble";
  const t = relevant[0];
  const fam = familyOf(t.sport);
  if (fam === "fuerza") return "fuerza";
  if (fam === "resistencia" && t.durationMin >= PROLONGED_MIN) return "prolongado";
  if ((t.rpe ?? 0) >= 8) return "intenso";
  return "aerobico";
}
