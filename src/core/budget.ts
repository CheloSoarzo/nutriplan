// Presupuesto y precios (fase C3). eat4fun NO inventa precios: solo usa los que ingresa la persona (o una fuente
// verificable autorizada en el futuro). Sin precios suficientes se muestran solo categorías relativas de costo,
// identificadas como estimación, y nunca un total en pesos armado con datos que no existen.

export type BudgetPeriod = "diario" | "semanal" | "mensual";
export type Budget = { period: BudgetPeriod; amountClp: number };
export type PriceRow = { foodId: string | null; name: string; priceClp: number; grams: number | null; observedOn: string; source: "usuario" | "fuente" };

/** Precio por 100 g o ml del registro más reciente de cada alimento (solo con peso comercial informado). */
export function pricePer100(rows: PriceRow[]): Record<string, number> {
  const latest = new Map<string, PriceRow>();
  for (const r of rows) {
    if (!r.foodId || !r.grams || r.grams <= 0 || r.priceClp <= 0) continue;
    const prev = latest.get(r.foodId);
    if (!prev || r.observedOn > prev.observedOn) latest.set(r.foodId, r);
  }
  const out: Record<string, number> = {};
  for (const [id, r] of latest) out[id] = Math.round((r.priceClp / r.grams!) * 100 * 100) / 100;
  return out;
}

export type CostEstimate = {
  /** Suma en pesos SOLO de lo que tiene precio. */
  knownClp: number;
  priced: number;
  total: number;
  /** true solo si todos los productos tienen precio. */
  complete: boolean;
  missing: string[];
};

export function estimateCost(needs: { foodId: string | null; name: string; grams: number }[], per100: Record<string, number>): CostEstimate {
  let knownClp = 0;
  let priced = 0;
  const missing: string[] = [];
  for (const n of needs) {
    const p = n.foodId ? per100[n.foodId] : undefined;
    if (p == null || !n.grams) {
      missing.push(n.name);
      continue;
    }
    priced++;
    knownClp += (p * n.grams) / 100;
  }
  return { knownClp: Math.round(knownClp), priced, total: needs.length, complete: missing.length === 0 && needs.length > 0, missing };
}

/** Presupuesto para una cantidad de días (diario × días; semanal / 7; mensual / 30). */
export function budgetForDays(b: Budget, days: number): number {
  const perDay = b.period === "diario" ? b.amountClp : b.period === "semanal" ? b.amountClp / 7 : b.amountClp / 30;
  return Math.round(perDay * days);
}

export type BudgetCheck =
  | { status: "sin_presupuesto" }
  | { status: "sin_precios"; text: string }
  | { status: "parcial"; knownClp: number; budgetClp: number; text: string }
  | { status: "dentro" | "excede"; totalClp: number; budgetClp: number; text: string };

const clp = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;

export function checkBudget(b: Budget | null, est: CostEstimate, days: number): BudgetCheck {
  if (!b) return { status: "sin_presupuesto" };
  const budgetClp = budgetForDays(b, days);
  if (!est.priced)
    return { status: "sin_precios", text: "Aún no tienes precios guardados: mostramos solo si cada plato es de costo bajo, medio o alto (estimación). Agrega tus precios para comparar con tu presupuesto." };
  if (!est.complete)
    return {
      status: "parcial",
      knownClp: est.knownClp,
      budgetClp,
      text: `Con tus precios, ${est.priced} de ${est.total} productos suman ${clp(est.knownClp)}. Faltan precios de ${est.missing.length} productos, así que no hay un total exacto.`,
    };
  const total = est.knownClp;
  return total <= budgetClp
    ? { status: "dentro", totalClp: total, budgetClp, text: `Con tus precios, la compra suma ${clp(total)}: dentro de tu presupuesto de ${clp(budgetClp)} para ${days} días.` }
    : {
        status: "excede",
        totalClp: total,
        budgetClp,
        text: `Con tus precios, la compra suma ${clp(total)} y tu presupuesto para ${days} días es ${clp(budgetClp)}. Puedes pedir una minuta más económica; tus alergias y restricciones se mantienen igual.`,
      };
}
