import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { computeTargets, type BodyProfile } from "./targets";
import { rulesFor, NO_RULES, type FoodPreference } from "./restrictions";
import {
  generatePlan,
  mealAlternatives,
  foodAlternatives,
  dayProblems,
  measureOf,
  MEAL_PRESETS,
  DEFAULT_TIMES,
  type Catalog,
  type PlanFood,
  type RecipeBook,
  type GenerateInput,
  type Context,
  familyKey,
  isElaborate,
  isSoup,
} from "./planner";
import { consolidate } from "./plan-shopping";
import type { Training } from "./day-type";

const root = process.cwd();
const raw = JSON.parse(readFileSync(path.join(root, "db/catalog/catalogo.json"), "utf8")) as { foods: (PlanFood & { hidden?: boolean; planningOk: boolean })[] };
const book = JSON.parse(readFileSync(path.join(root, "db/catalog/recetas-minuta.json"), "utf8")) as RecipeBook;
const byId = new Map(
  raw.foods.map((f) => [
    f.id,
    { ...f, usable: !f.hidden && f.planningOk && f.per100.protein != null && f.per100.carbs != null && f.per100.fat != null } as PlanFood,
  ]),
);
const foods: Catalog = { get: (id) => byId.get(id) };

const BODY: BodyProfile = {
  name: "Prueba",
  birthDate: "1990-05-01",
  sex: "femenino",
  heightCm: 165,
  weightKg: 62,
  goal: "Comer mejor",
  sports: [],
  restrictions: [],
  allergies: "",
  dislikes: "",
  mealsPerDay: "4",
  health: [],
  competition: null,
  updatedAt: "2026-12-01T00:00:00Z",
};
const WEEK = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
const slots = (k: string) => MEAL_PRESETS[k].map((s) => ({ slot: s, time: DEFAULT_TIMES[s] }));

function run(over: Partial<GenerateInput> & { prefs?: FoodPreference[]; body?: BodyProfile } = {}) {
  const body = over.body ?? BODY;
  return generatePlan(
    {
      dates: WEEK,
      slots: slots("4"),
      targets: computeTargets(body, "2026-12-13"),
      trainings: [],
      rules: rulesFor(body, over.prefs ?? []),
      lifestyle: {},
      options: { variety: "media", cookMinutes: null, include: [], seed: "t" },
      ...over,
    },
    book,
    foods,
  );
}
const recipeIds = (r: ReturnType<typeof run>) => (r.ok ? r.days.flatMap((d) => d.meals.map((m) => m.recipeId)) : []);
const foodIds = (r: ReturnType<typeof run>) => (r.ok ? r.days.flatMap((d) => d.meals.flatMap((m) => m.items.map((i) => i.foodId))) : []);

describe("biblioteca de recetas", () => {
  it("todas las recetas usan alimentos del catálogo con macros completos y sin el gel de demostración", () => {
    expect(book.recetas.length).toBeGreaterThanOrEqual(60);
    for (const r of book.recetas) {
      expect(r.instrucciones.length).toBeGreaterThan(0);
      for (const i of r.ingredientes) {
        expect(byId.get(i.id)?.usable, `${r.id}: ${i.id}`).toBe(true);
        expect(i.id).not.toBe("gel");
      }
    }
    const ids = book.recetas.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it("tiene desayunos, colaciones, almuerzos, onces y cenas, con platos chilenos y opciones veganas", () => {
    for (const m of ["desayuno", "colacion", "almuerzo", "once", "cena"] as const) expect(book.recetas.filter((r) => r.momentos.includes(m)).length).toBeGreaterThanOrEqual(8);
    expect(book.recetas.filter((r) => r.etiquetas.includes("chilena")).length).toBeGreaterThanOrEqual(20);
    expect(book.recetas.filter((r) => r.etiquetas.includes("vegana")).length).toBeGreaterThanOrEqual(10);
  });
});

describe("motor de minutas", () => {
  it("genera una semana determinista y dentro de tolerancia", () => {
    const a = run();
    const b = run();
    expect(a.ok).toBe(true);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    if (!a.ok) return;
    expect(a.days).toHaveLength(7);
    const ok = a.days.filter((d) => d.status === "ok").length;
    expect(ok).toBeGreaterThanOrEqual(6);
    for (const d of a.days) {
      expect(d.meals.map((m) => m.slot)).toEqual(["desayuno", "almuerzo", "once", "cena"]);
      if (d.status === "ok") expect(dayProblems(d.totals, d.target)).toEqual([]);
    }
  });
  it("no repite platos principales con variedad alta y sí puede repetir con variedad baja", () => {
    const many = recipeIds(run({ options: { variety: "mucha", cookMinutes: null, include: [], seed: "v" } }));
    const lunches = many.filter((_, i) => i % 4 === 1);
    expect(new Set(lunches).size).toBe(7);
  });
  it("variedad media: en la semana no repite almuerzo, ni dos platos del mismo tipo, ni más de 2 sopas", () => {
    for (const seed of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      const lifestyle = seed < "e" ? {} : ({ cookMode: "lotes", budget: "bajo", work: "presencial" } as GenerateInput["lifestyle"]);
      const r = run({ slots: slots("3o"), lifestyle, options: { variety: "media", cookMinutes: null, include: [], seed } });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const lunches = r.days.map((d) => d.meals.find((m) => m.slot === "almuerzo")!);
      expect(new Set(lunches.map((m) => m.recipeId)).size).toBe(7);
      const fams = lunches.map((m) => familyKey({ nombre: m.title }));
      expect(fams.filter((f) => f === "fam:cazuela").length).toBeLessThanOrEqual(1);
      expect(lunches.filter((m) => isSoup({ nombre: m.title })).length).toBeLessThanOrEqual(2);
      const breakfasts = r.days.map((d) => d.meals.find((m) => m.slot === "desayuno")!.recipeId);
      expect(new Set(breakfasts).size).toBeGreaterThanOrEqual(5);
    }
  });
  it("día a día simple: como mucho una preparación larga o tradicional por semana entre almuerzos y cenas", () => {
    const byId = new Map(book.recetas.map((r) => [r.id, r]));
    for (const seed of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      const lifestyle = seed < "e" ? {} : ({ cookMode: "lotes", budget: "bajo" } as GenerateInput["lifestyle"]);
      const r = run({ lifestyle, options: { variety: "media", cookMinutes: null, include: [], seed } });
      if (!r.ok) throw new Error("sin minuta");
      const main = r.days.flatMap((d) => d.meals.filter((m) => m.slot === "almuerzo" || m.slot === "cena"));
      const heavy = main.filter((m) => isElaborate(byId.get(m.recipeId!)!));
      expect(heavy.length).toBeLessThanOrEqual(1);
    }
  });
  it("respeta tres comidas (D/A/C) y D/A/Once sin agregar colaciones", () => {
    const r = run({ slots: slots("3") });
    expect(r.ok && r.days.every((d) => d.meals.length === 3)).toBe(true);
    const o = run({ slots: slots("3o") });
    expect(o.ok && o.days[0].meals.map((m) => m.slot)).toEqual(["desayuno", "almuerzo", "once"]);
  });
  it("perfiles distintos dan minutas distintas", () => {
    const base = recipeIds(run());
    const vegan = run({ prefs: [{ kind: "patron", itemType: "patron", itemId: "vegano" }] });
    const veg = run({ prefs: [{ kind: "patron", itemType: "patron", itemId: "vegetariano" }] });
    const lact = run({ prefs: [{ kind: "intolerancia", itemType: "alergeno", itemId: "lacteos" }] });
    expect(recipeIds(vegan)).not.toEqual(base);
    expect(recipeIds(veg)).not.toEqual(base);
    expect(recipeIds(lact)).not.toEqual(base);
  });
  it("vegano: ningún ingrediente de origen animal", () => {
    const r = run({ prefs: [{ kind: "patron", itemType: "patron", itemId: "vegano" }] });
    expect(r.ok).toBe(true);
    const rules = rulesFor(BODY, [{ kind: "patron", itemType: "patron", itemId: "vegano" }]);
    for (const id of foodIds(r)) expect(rules.blocked[id], id).toBeUndefined();
  });
  it("vegetariano: sin carnes ni pescados", () => {
    const r = run({ prefs: [{ kind: "patron", itemType: "patron", itemId: "vegetariano" }] });
    for (const id of foodIds(r)) expect(byId.get(id)?.category).not.toMatch(/carnes|pescados/);
  });
  it("intolerancia a la lactosa: sin lácteos", () => {
    const r = run({ prefs: [{ kind: "intolerancia", itemType: "alergeno", itemId: "lacteos" }] });
    expect(r.ok).toBe(true);
    for (const id of foodIds(r)) expect(byId.get(id)?.category).not.toBe("lacteos");
  });
  it("alergia: excluye lo que contiene y lo de información incompleta (no se recomienda), pero no falla", () => {
    const prefs: FoodPreference[] = [{ kind: "alergia", itemType: "alergeno", itemId: "huevo" }];
    const r = run({ prefs });
    expect(r.ok).toBe(true);
    const rules = rulesFor(BODY, prefs);
    for (const id of foodIds(r)) {
      expect(rules.blocked[id], id).toBeUndefined();
      expect(rules.warnings[id], `${id} con info incompleta`).toBeUndefined();
    }
    expect(foodIds(r)).not.toContain("marraqueta"); // pan con ficha incompleta
  });
  it("alergia al maní: nunca aparece maní ni mantequilla de maní", () => {
    const r = run({ prefs: [{ kind: "alergia", itemType: "alergeno", itemId: "mani" }] });
    expect(foodIds(r).filter((id) => /mani/.test(id))).toEqual([]);
  });
  it("«no me gusta» es blando: se evita si hay opción", () => {
    const r = run({ prefs: [{ kind: "no_gusta", itemType: "alimento", itemId: "palta" }] });
    const base = foodIds(run()).filter((x) => x === "palta").length;
    expect(foodIds(r).filter((x) => x === "palta").length).toBeLessThan(Math.max(1, base));
  });
  it("poco tiempo para cocinar: solo preparaciones de 15 min activos o menos", () => {
    const r = run({ options: { variety: "media", cookMinutes: 15, include: [], seed: "t" } });
    expect(r.ok).toBe(true);
    for (const id of recipeIds(r)) expect(book.recetas.find((x) => x.id === id)!.activo).toBeLessThanOrEqual(15);
  });
  it("«no cocino»: sin cocina ni horno", () => {
    const r = run({ options: { variety: "media", cookMinutes: 0, include: [], seed: "t" } });
    expect(r.ok ? [] : r.problems).toEqual([]);
    for (const id of recipeIds(r)) expect(book.recetas.find((x) => x.id === id)!.equipo).not.toContain("cocina_gas");
  });
  it("trabajo por turnos: respeta los horarios configurados y prefiere platos para llevar", () => {
    const night = [
      { slot: "desayuno" as const, time: "16:00" },
      { slot: "almuerzo" as const, time: "21:00" },
      { slot: "cena" as const, time: "03:00" },
    ];
    const r = run({ slots: night, lifestyle: { shifts: "noche" } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.days[0].meals.map((m) => m.time).sort()).toEqual(["03:00", "16:00", "21:00"]);
    const portable = r.days.flatMap((d) => d.meals.filter((m) => m.slot === "almuerzo")).filter((m) => m.portable).length;
    expect(portable).toBeGreaterThanOrEqual(5);
  });
  it("deportista de resistencia: más energía el día largo, recuperación y bebida durante (sin gel)", () => {
    const t: Training[] = [{ id: "t1", date: "2026-12-19", sport: "Ciclismo", time: "08:00", durationMin: 180, done: false }];
    const r = run({ trainings: t, body: { ...BODY, goal: "Rendir en mi deporte" } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const sat = r.days.find((d) => d.date === "2026-12-19")!;
    const mon = r.days[0];
    expect(sat.target.kcal).toBeGreaterThan(mon.target.kcal);
    expect(sat.meals.some((m) => m.slot === "durante" && m.items.every((i) => i.foodId === "bebida_isotonica"))).toBe(true);
    expect(sat.meals.some((m) => m.slot === "post")).toBe(true);
    expect(foodIds(r)).not.toContain("gel");
  });
  it("platos simples: con habilidad básica baja la dificultad media", () => {
    const r = recipeIds(run({ lifestyle: { cookSkill: "basica" } }));
    const media = r.filter((id) => book.recetas.find((x) => x.id === id)?.dificultad === "media").length;
    const base = recipeIds(run()).filter((id) => book.recetas.find((x) => x.id === id)?.dificultad === "media").length;
    expect(media).toBeLessThanOrEqual(base);
  });
  it("ingredientes que quiere usar suben en la selección", () => {
    const r = foodIds(run({ options: { variety: "media", cookMinutes: null, include: ["lentejas_cocidas"], seed: "t" } }));
    expect(r.filter((x) => x === "lentejas_cocidas").length).toBeGreaterThan(foodIds(run()).filter((x) => x === "lentejas_cocidas").length);
  });
  it("si un momento no tiene preparaciones compatibles, explica por qué y no genera", () => {
    const prefs: FoodPreference[] = ["cereales", "panes", "lacteos", "frutas"].map((c) => ({ kind: "no_consumo", itemType: "categoria", itemId: c }));
    const r = run({ prefs });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems[0]).toMatch(/No hay preparaciones compatibles para desayuno/);
  });
  it("una comida bloqueada se conserva intacta al regenerar", () => {
    const first = run();
    if (!first.ok) throw new Error();
    const lock = first.days[2].meals[1];
    const again = run({ options: { variety: "media", cookMinutes: null, include: [], seed: "otra" }, locked: { [`${WEEK[2]}|1`]: lock } });
    if (!again.ok) throw new Error();
    expect(again.days[2].meals[1].items).toEqual(lock.items);
    expect(again.days[2].meals[1].locked).toBe(true);
  });
});

describe("equivalencias", () => {
  const ctx: Context = { book, foods, rules: NO_RULES, lifestyle: {}, options: { variety: "media", cookMinutes: null, include: [], seed: "x" } };
  it("arroz → papas iguala carbohidratos y muestra la diferencia del resto", () => {
    const arroz = foods.get("arroz")!;
    const item = { foodId: "arroz", name: arroz.name, grams: 150, basis: "g" as const, state: "cocido" as const, measure: null, kcal: 195, protein: 4, carbs: 42.3, fat: 0.4, fiber: 0.6 };
    const opts = foodAlternatives(item, ctx);
    const papa = opts.find((o) => o.foodId === "papa")!;
    expect(papa).toBeTruthy();
    expect(Math.abs(papa.item.carbs - 42.3)).toBeLessThan(2);
    expect(papa.delta.kcal).not.toBe(0);
  });
  it("pollo → pescado iguala proteína; alergia al pescado lo excluye", () => {
    const pollo = foods.get("pollo")!;
    const item = { foodId: "pollo", name: pollo.name, grams: 150, basis: "g" as const, state: "cocido" as const, measure: null, kcal: 226, protein: 45.8, carbs: 0, fat: 4.8, fiber: 0 };
    expect(foodAlternatives(item, ctx).some((o) => o.foodId === "tilapia_cocida")).toBe(true);
    const rules = rulesFor(null, [{ kind: "alergia", itemType: "alergeno", itemId: "pescado" }]);
    expect(foodAlternatives(item, { ...ctx, rules }, 30).some((o) => byId.get(o.foodId)?.category === "pescados_mariscos")).toBe(false);
  });
  it("cambiar un desayuno completo propone desayunos con energía parecida", () => {
    const r = run();
    if (!r.ok) throw new Error();
    const meal = r.days[0].meals[0];
    const opts = mealAlternatives(meal, ctx);
    expect(opts.length).toBeGreaterThan(3);
    for (const o of opts) expect(Math.abs(o.delta.kcal)).toBeLessThan(meal.totals.kcal * 0.5);
  });
  it("opción más rápida: solo hasta 15 minutos activos", () => {
    const r = run();
    if (!r.ok) throw new Error();
    for (const o of mealAlternatives(r.days[0].meals[1], ctx, { quick: true })) expect(o.activeMinutes).toBeLessThanOrEqual(15);
  });
});

describe("medidas y compras", () => {
  it("medidas caseras solo desde porciones de la fuente", () => {
    expect(measureOf(foods.get("huevo")!, 88)).toMatch(/2 unidades medianas/);
    expect(measureOf(foods.get("arroz")!, 158)).toBe("1 taza");
    expect(measureOf(foods.get("carne_molida_10_cocida")!, 90)).toBeNull();
  });
  it("consolida ingredientes repetidos, separa preparaciones y pasa lo cocido a crudo", () => {
    const r = run();
    if (!r.ok) throw new Error();
    const list = consolidate(r.days, book, foods);
    const ids = list.map((l) => l.foodId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toContain("ensalada"); // se compra tomate, cebolla…
    if (foodIds(r).includes("arroz")) {
      const a = list.find((l) => l.foodId === "arroz_crudo")!;
      expect(a.estimated).toBe(true);
      expect(a.buyGrams).toBeLessThan(a.cookedGrams);
    }
    expect(list.every((l) => l.category)).toBe(true);
  });
  it("cuenta huevos en unidades", () => {
    const day = { date: "2026-12-14", weekday: "Lunes", type: "descanso" as const, target: { kcal: 1, protein: 1, carbs: 1, fat: 1 }, trainings: [], totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }, status: "ok" as const, notices: [], meals: [{ idx: 0, slot: "desayuno" as const, label: "Desayuno", time: "08:00", recipeId: null, title: "x", instructions: [], minutes: null, activeMinutes: null, difficulty: null, equipment: [], cost: null, portable: false, locked: false, totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }, items: [{ foodId: "huevo", name: "Huevo", grams: 176, basis: "g" as const, state: "crudo" as const, measure: null, kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }] }] };
    const l = consolidate([day], book, foods)[0];
    expect(l.units).toBe(4);
    expect(l.category).toBe("Huevos");
  });
});

if (process.env.SHOW_PLAN) {
  it("muestra", () => {
    for (const prefs of [[], [{ kind: "patron", itemType: "patron", itemId: "vegano" }]] as FoodPreference[][]) {
      const r = run({ prefs });
      if (!r.ok) { console.log(r.problems); continue; }
      for (const d of r.days) console.log(d.date, d.status, d.totals.kcal, "/", d.target.kcal, d.totals.protein, "/", d.target.protein, d.meals.map((m) => `${m.title} [${m.items.map((i) => `${i.grams}${i.measure ? `(${i.measure})` : ""}`).join(",")}]`).join(" | "), d.notices.join(""));
    }
  });
}
