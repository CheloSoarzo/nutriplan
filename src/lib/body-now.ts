import type { BodyEval, Measurement } from "@/core/body";
import type { BodyProfile } from "@/core/targets";

/** Peso más reciente: última evaluación o medición; si no hay, el del perfil. */
export function currentWeight(body: BodyProfile | null, evals: BodyEval[], measurements: Measurement[]): number | null {
  const dated = [
    ...evals.map((e) => ({ date: e.date, kg: e.weightKg })),
    ...measurements.filter((m) => m.weightKg).map((m) => ({ date: m.date, kg: m.weightKg! })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return dated.at(-1)?.kg ?? body?.weightKg ?? null;
}
