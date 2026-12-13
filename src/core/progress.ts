// Centro de progreso (fase D). Código puro: períodos, comparación con el período anterior y resúmenes. Solo usa
// datos registrados: un día sin registros NO cuenta como 0 kcal (no se inventan mediciones ni se rellenan huecos).
import { addDays, daysBetween } from "./dates";

export type Period = "7d" | "30d" | "90d" | "6m" | "1a" | "personalizado";
export const PERIODS: { id: Period; label: string; days: number }[] = [
  { id: "7d", label: "7 días", days: 7 },
  { id: "30d", label: "30 días", days: 30 },
  { id: "90d", label: "90 días", days: 90 },
  { id: "6m", label: "6 meses", days: 182 },
  { id: "1a", label: "1 año", days: 365 },
];
export const MAX_RANGE_DAYS = 400;

export type DayIntake = { date: string; kcal: number; protein: number; carbs: number; fat: number; meals: number };
export type DayWater = { date: string; ml: number };

/** Rango [from, to] del período que termina hoy, y el período anterior de igual largo. */
export function periodRange(period: Period, today: string, custom?: { from: string; to: string }) {
  let from: string, to: string;
  if (period === "personalizado" && custom) ({ from, to } = custom);
  else {
    const n = PERIODS.find((p) => p.id === period)?.days ?? 30;
    to = today;
    from = addDays(today, -(n - 1));
  }
  const len = daysBetween(from, to) + 1;
  return { from, to, days: len, prev: { from: addDays(from, -len), to: addDays(from, -1) } };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Promedios sobre los días CON registros (y cuántos días tienen datos). */
export function intakeSummary(days: DayIntake[]) {
  const logged = days.filter((d) => d.meals > 0);
  const kcal = avg(logged.map((d) => d.kcal));
  const p = avg(logged.map((d) => d.protein));
  const c = avg(logged.map((d) => d.carbs));
  const f = avg(logged.map((d) => d.fat));
  const energyFromMacros = p != null && c != null && f != null ? p * 4 + c * 4 + f * 9 : null;
  const share = (g: number | null, k: number) => (energyFromMacros && g != null ? Math.round(((g * k) / energyFromMacros) * 100) : null);
  return {
    loggedDays: logged.length,
    kcal,
    protein: p,
    carbs: c,
    fat: f,
    distribution: { protein: share(p, 4), carbs: share(c, 4), fat: share(f, 9) },
  };
}

export function waterSummary(days: DayWater[]) {
  const logged = days.filter((d) => d.ml > 0);
  return { loggedDays: logged.length, ml: avg(logged.map((d) => d.ml)) };
}

/** Diferencia entre períodos, solo si ambos tienen datos suficientes (al menos 3 días o la mitad del período). */
export function compare(cur: number | null, prev: number | null, curDays: number, prevDays: number, periodDays: number) {
  const enough = (n: number) => n >= Math.min(3, periodDays) && n >= Math.ceil(periodDays / 7);
  if (cur == null || prev == null || !enough(curDays) || !enough(prevDays)) return null;
  return { diff: cur - prev, pct: prev ? ((cur - prev) / prev) * 100 : null };
}

/** Tendencia de peso por regresión lineal (kg por semana). Requiere ≥ 3 mediciones en ≥ 14 días. */
export function weightTrend(points: { date: string; kg: number }[]) {
  if (points.length < 3) return null;
  const t0 = points[0].date;
  const xs = points.map((p) => daysBetween(t0, p.date));
  if (xs[xs.length - 1] < 14) return null;
  const ys = points.map((p) => p.kg);
  const mx = avg(xs)!;
  const my = avg(ys)!;
  const num = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0);
  const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  if (!den) return null;
  return { kgPerWeek: (num / den) * 7, points: points.length, spanDays: xs[xs.length - 1] };
}
