import { describe, expect, it } from "vitest";
import { dayBalance, gramsFor, itemNutrients, parseCustomFood, parseMealInput, slotFromPlan, sumNutrients, type FoodData } from "./meal-log";
import { catalogFood } from "@/lib/food-data";

const TODAY = "2026-12-13";
/** Alimento de prueba: 25 g de carbohidratos por 100 g = 100 kcal por 100 g (4/4/9). */
const P100: FoodData = { ref: "custom:x", name: "Prueba", per100: { protein: 0, carbs: 25, fat: 0, fiber: null }, basis: "g", portionGrams: null, portionName: null, source: "test", estimated: false };
const kcal = (k: number) => ({ ...itemNutrients(P100, k) });

describe("cálculo del diario (fase B)", () => {
  it("energía con 4/4/9 desde los macros, igual que el resto de la app", () => {
    const huevo = catalogFood("huevo")!;
    const n = itemNutrients(huevo, 110);
    expect(n.kcal).toBeCloseTo((huevo.per100.protein * 4 + huevo.per100.carbs * 4 + huevo.per100.fat * 9) * 1.1, 0);
    expect(n.fiber).toBeNull(); // el catálogo de demostración no trae fibra: no se inventa
  });

  it("unidades: «2 huevos» = 2 porciones de 55 g; sin porción definida no se adivina", () => {
    const huevo = catalogFood("huevo")!;
    expect(gramsFor(huevo, 2, "unidad")).toBe(110);
    expect(gramsFor(P100, 2, "unidad")).toBeNull();
    expect(gramsFor(P100, 150, "g")).toBe(150);
  });

  it("fibra: se suma solo si todos los alimentos la tienen", () => {
    const withFiber = { ...P100, per100: { ...P100.per100, fiber: 10 } };
    expect(sumNutrients([itemNutrients(withFiber, 100), itemNutrients(withFiber, 50)])).toMatchObject({ fiber: 15, fiberComplete: true });
    expect(sumNutrients([itemNutrients(withFiber, 100), itemNutrients(P100, 50)]).fiberComplete).toBe(false);
  });

  it("caso obligatorio: objetivo 2.200; desayuno 450, almuerzo 750, cena 800; borrar almuerzo", () => {
    const target = { kcal: 2200, protein: 150, carbs: 250, fat: 60 };
    const b = kcal(450), l = kcal(750), d = kcal(800);
    let r = dayBalance(target, [b]);
    expect([r.consumed.kcal, r.remaining!.kcal]).toEqual([450, 1750]);
    r = dayBalance(target, [b, l]);
    expect([r.consumed.kcal, r.remaining!.kcal]).toEqual([1200, 1000]);
    r = dayBalance(target, [b, l, d]);
    expect([r.consumed.kcal, r.remaining!.kcal]).toEqual([2000, 200]);
    r = dayBalance(target, [b, d]);
    expect([r.consumed.kcal, r.remaining!.kcal]).toEqual([1250, 950]);
    // Pasarse se muestra tal cual: restante negativo y marcado, sin esconderlo.
    r = dayBalance(target, [b, l, d, kcal(400)]);
    expect(r).toMatchObject({ exceeded: true, remaining: { kcal: -200 } });
  });

  it("sin objetivo (plan bloqueado): se muestra lo consumido, sin restante", () => {
    expect(dayBalance(null, [kcal(300)])).toMatchObject({ target: null, remaining: null, consumed: { kcal: 300 } });
  });

  it("día vacío: 0 registrado, sin afirmar que no comió", () => {
    expect(dayBalance({ kcal: 2000, protein: 1, carbs: 1, fat: 1 }, []).consumed.kcal).toBe(0);
  });

  it("momentos del plan → momentos del diario", () => {
    expect(["Desayuno", "Colación", "Almuerzo", "Pre-entreno", "Once", "Cena", "Durante"].map(slotFromPlan)).toEqual([
      "desayuno", "colacion", "almuerzo", "colacion", "once", "cena", "colacion",
    ]);
  });
});

describe("validación de lo que manda el teléfono", () => {
  const ok = { date: TODAY, slot: "almuerzo", origin: "manual", items: [{ ref: "catalog:arroz", quantity: 150, unit: "g" }] };
  it("acepta referencias y cantidades e IGNORA valores nutricionales del navegador", () => {
    const r = parseMealInput({ ...ok, items: [{ ...ok.items[0], kcal: 1, protein: 999 }], kcal: 5 }, { today: TODAY });
    expect("meal" in r && r.meal.items).toEqual([{ ref: "catalog:arroz", quantity: 150, unit: "g" }]);
    expect(JSON.stringify(r)).not.toMatch(/999|kcal/);
  });
  it("rechaza alimentos sin datos, fechas futuras, momentos y cantidades inválidas", () => {
    expect(parseMealInput({ ...ok, items: [{ label: "café", quantity: 1, unit: "g" }] }, { today: TODAY })).toEqual({ problem: expect.stringMatching(/sin datos/) });
    expect("problem" in parseMealInput({ ...ok, date: "2026-12-14" }, { today: TODAY })).toBe(true);
    expect("problem" in parseMealInput({ ...ok, date: "2026-02-30" }, { today: TODAY })).toBe(true);
    expect("problem" in parseMealInput({ ...ok, slot: "brunch" }, { today: TODAY })).toBe(true);
    expect("problem" in parseMealInput({ ...ok, items: [{ ref: "catalog:arroz", quantity: -5, unit: "g" }] }, { today: TODAY })).toBe(true);
    expect("problem" in parseMealInput({ ...ok, items: [] }, { today: TODAY })).toBe(true);
    expect("problem" in parseMealInput({ ...ok, items: [{ ref: "catalog:'; drop table x;--", quantity: 1, unit: "g" }] }, { today: TODAY })).toBe(true);
  });
  it("registro retroactivo permitido (fecha pasada)", () => {
    expect("meal" in parseMealInput({ ...ok, date: "2026-11-01" }, { today: TODAY })).toBe(true);
  });
});

describe("alimentos propios: nunca se inventan valores", () => {
  it("exige proteínas, carbohidratos y grasas; no asume cero", () => {
    expect(parseCustomFood({ name: "Café con leche", protein: 3 })).toEqual({ problem: expect.stringMatching(/Faltan/) });
  });
  it("todo en cero solo si la etiqueta dice 0 kcal", () => {
    expect("problem" in parseCustomFood({ name: "Agua mineral", protein: 0, carbs: 0, fat: 0 })).toBe(true);
    expect("food" in parseCustomFood({ name: "Agua mineral", protein: 0, carbs: 0, fat: 0, labelKcal: 0, source: "etiqueta" })).toBe(true);
  });
  it("valores por porción se llevan a 100 g y se valida la coherencia con la etiqueta", () => {
    const r = parseCustomFood({ name: "Barra", per: 40, protein: 8, carbs: 20, fat: 4, labelKcal: 148, source: "etiqueta" });
    expect("food" in r && r.food).toMatchObject({ protein: 20, carbs: 50, fat: 10, labelKcal: 370, estimated: false });
    expect("problem" in parseCustomFood({ name: "Barra", per: 40, protein: 8, carbs: 20, fat: 4, labelKcal: 500 })).toBe(true);
  });
  it("la estimación queda marcada como estimada", () => {
    const r = parseCustomFood({ name: "Empanada de pino", protein: 10, carbs: 30, fat: 15, source: "estimado" });
    expect("food" in r && r.food.estimated).toBe(true);
  });
});
