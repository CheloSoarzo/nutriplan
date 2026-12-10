import { macrosFor, sumMacros, type Food, type Macros } from "./nutrition";

// Ajuste de porciones: escala los gramos de cada alimento según su macro dominante para que el día
// calce con el objetivo (energía ±2 %, cada macro ±5 %). Código puro y determinista.
// Borrador del generador heurístico (D6): en la Fase 6 se suma la jerarquía de restricciones.

export type FitItem = { food: Food; grams: number; fixed?: boolean };
type Role = "protein" | "carbs" | "fat" | null;

export function roleOf(f: Food): Role {
  const p = f.per100;
  const e = p.protein * 4 + p.carbs * 4 + p.fat * 9;
  if (e < 45) return null; // verduras y bebidas livianas: porción fija
  if ((p.protein * 4) / e >= 0.4) return "protein";
  if ((p.fat * 9) / e >= 0.55) return "fat";
  if ((p.carbs * 4) / e >= 0.5) return "carbs";
  return null;
}

function step(f: Food, g: number) {
  if (g < 20) return Math.max(1, Math.round(g));
  return Math.max(5, Math.round(g / 5) * 5);
}

const total = (items: FitItem[]) => sumMacros(items.map((i) => macrosFor(i.food, i.grams)));

/** Devuelve los gramos ajustados en el mismo orden. Cada alimento queda entre 50 % y 180 % de su porción original. */
export function fitPortions(items: FitItem[], target: Macros): number[] {
  const base = items.map((i) => i.grams);
  const roles = items.map((i) => (i.fixed ? null : roleOf(i.food)));
  const work = items.map((i) => ({ ...i }));
  for (let it = 0; it < 40; it++) {
    for (const m of ["protein", "carbs", "fat"] as const) {
      const idx = roles.map((r, k) => (r === m ? k : -1)).filter((k) => k >= 0);
      if (!idx.length) continue;
      const all = total(work)[m];
      const mine = sumMacros(idx.map((k) => macrosFor(work[k].food, work[k].grams)))[m];
      const others = all - mine;
      if (mine <= 0) continue;
      const factor = Math.max(0, target[m] - others) / mine;
      for (const k of idx) work[k].grams = Math.min(base[k] * 1.8, Math.max(base[k] * 0.5, work[k].grams * factor));
    }
  }
  return work.map((w, k) => (roles[k] ? step(w.food, w.grams) : base[k]));
}

export function withinTarget(m: Macros, t: Macros) {
  const ok = (a: number, b: number, tol: number) => Math.abs(a - b) <= Math.max(tol * b, 3);
  return ok(m.kcal, t.kcal, 0.02) && ok(m.protein, t.protein, 0.05) && ok(m.carbs, t.carbs, 0.05) && ok(m.fat, t.fat, 0.05);
}
