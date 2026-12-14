// Pruebas de la fase C4 (código puro): motor de porciones del grupo y configuración comercial.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { computeTargets, type BodyProfile } from "./targets";
import { rulesFor } from "./restrictions";
import { MEAL_PRESETS, type Catalog, type PlanFood, type RecipeBook } from "./planner";
import { planShared, type Member, type MemberProfile } from "./household";
import { aiCostEstimate, commercialProblems, DEFAULT_COMMERCIAL, groupState, tierFeature } from "./commercial";

const root = process.cwd();
const raw = JSON.parse(readFileSync(path.join(root, "db/catalog/catalogo.json"), "utf8")) as { foods: (PlanFood & { hidden?: boolean; planningOk: boolean })[] };
const book = JSON.parse(readFileSync(path.join(root, "db/catalog/recetas-minuta.json"), "utf8")) as RecipeBook;
const byId = new Map(raw.foods.map((f) => [f.id, { ...f, usable: !f.hidden && f.planningOk && f.per100.protein != null && f.per100.carbs != null && f.per100.fat != null } as PlanFood]));
const foods: Catalog = { get: (id) => byId.get(id) };

const BODY: BodyProfile = {
  name: "A",
  birthDate: "1990-05-01",
  sex: "femenino",
  heightCm: 160,
  weightKg: 58,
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
function profile(body: BodyProfile): MemberProfile {
  const rules = rulesFor(body, []);
  return {
    plannable: true,
    targets: computeTargets(body, "2026-12-13"),
    blocked: Object.keys(rules.blocked),
    warnings: Object.keys(rules.warnings),
    avoided: Object.keys(rules.avoided),
    liked: Object.keys(rules.liked),
    unrecognized: rules.unrecognized.length > 0,
    equipment: [],
    cookMinutes: null,
    slots: MEAL_PRESETS["4"],
    trainings: [],
  };
}
const ANA: Member = { id: "ana", name: "Ana", profile: profile(BODY) };
const BETO: Member = { id: "beto", name: "Beto", profile: profile({ ...BODY, name: "B", sex: "masculino", heightCm: 182, weightKg: 88, allergies: "gluten" }) };
const CARLA: Member = { id: "carla", name: "Carla", profile: profile({ ...BODY, name: "C", restrictions: ["Vegano"] }) };
const DANI: Member = { id: "dani", name: "Dani", profile: profile({ ...BODY, name: "D", sex: "masculino", heightCm: 175, weightKg: 70, allergies: "mani, pescado" }) };
const WEEK = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
const kcal = (items: { foodId: string; grams: number }[]) => items.reduce((a, i) => a + ((byId.get(i.foodId)?.per100.kcal ?? 0) * i.grams) / 100, 0);

function run(members: Member[], slots: ("almuerzo" | "cena" | "desayuno")[] = ["almuerzo", "cena"], extra: Partial<Parameters<typeof planShared>[0]> = {}) {
  const ids = members.map((m) => m.id);
  return planShared(
    {
      dates: WEEK,
      sharing: Object.fromEntries(WEEK.map((d) => [d, Object.fromEntries(slots.map((s) => [s, ids]))])),
      members,
      options: { variety: "media", seed: "c4" },
      ...extra,
    },
    book,
    foods,
  );
}

describe("motor de porciones del grupo", () => {
  it("nunca da a una persona alérgica un alimento bloqueado para ella (pareja y familia de 4)", () => {
    for (const members of [[ANA, BETO], [ANA, BETO, CARLA, DANI]]) {
      const r = run(members);
      for (const m of members) {
        const blocked = new Set(m.profile!.blocked);
        for (const p of Object.values(r.portions[m.id] ?? {})) for (const i of p.items) expect(blocked.has(i.foodId), `${m.name}: ${i.foodId}`).toBe(false);
      }
    }
  });
  it("cada persona recibe su propia porción (sin multiplicador fijo) y el total para cocinar es la suma", () => {
    const r = run([ANA, BETO]);
    let differ = 0;
    for (const d of r.days)
      for (const m of d.meals) {
        if (m.mode !== "compartida") continue;
        const a = r.portions.ana[m.key];
        const b = r.portions.beto[m.key];
        expect(a && b).toBeTruthy();
        if (Math.abs(kcal(b.items) / Math.max(1, kcal(a.items)) - 2) > 0.05) differ++;
        const sum = new Map<string, number>();
        for (const p of [a, b]) for (const i of p.items) sum.set(i.foodId, (sum.get(i.foodId) ?? 0) + i.grams);
        for (const t of m.totals) expect(Math.abs(t.grams - (sum.get(t.foodId) ?? 0))).toBeLessThanOrEqual(1);
      }
    expect(differ).toBeGreaterThan(0);
    // Beto (más alto y pesado) come más en promedio que Ana.
    const tot = (id: string) => Object.values(r.portions[id]).reduce((a, p) => a + kcal(p.items), 0);
    expect(tot("beto")).toBeGreaterThan(tot("ana"));
  });
  it("cuando no hay plato común busca base compartida o preparaciones separadas, y no inventa compatibilidad", () => {
    const r = run([ANA, BETO, CARLA, DANI]);
    const modes = new Set(r.days.flatMap((d) => d.meals.map((m) => m.mode)));
    expect([...modes].every((m) => ["compartida", "base_compartida", "separada", "sin_opcion"].includes(m))).toBe(true);
    for (const d of r.days)
      for (const m of d.meals) {
        if (m.mode === "separada") expect(m.separate.length).toBeGreaterThan(0);
        if (m.mode === "base_compartida") expect(m.variants.length).toBeGreaterThan(0);
      }
  });
  it("los avisos no dicen de quién es la restricción", () => {
    const r = run([ANA, BETO, CARLA, DANI]);
    const text = [...r.notices, ...r.days.flatMap((d) => [...d.notices, ...d.meals.map((m) => m.notice ?? "")])].join(" ").toLowerCase();
    expect(text).not.toMatch(/gluten|vegan|maní|mani|pescado/);
  });
  it("nunca afirma que cocinar junto elimina la contaminación cruzada", () => {
    const r = run([ANA, BETO]);
    const text = JSON.stringify(r).toLowerCase();
    expect(text).not.toMatch(/sin riesgo de contaminaci|elimina la contaminaci|libre de trazas/);
  });
  it("una persona sin perfil planificable queda fuera de las porciones automáticas y se avisa", () => {
    const sinPerfil: Member = { id: "eva", name: "Eva", profile: { ...ANA.profile!, plannable: false, targets: undefined } };
    const r = run([ANA, sinPerfil]);
    expect(r.portions.eva).toBeUndefined();
    expect(r.days[0].meals[0].excluded).toContain("eva");
  });
  it("una receta forzada (Momento FUN o cambio) solo se usa si es compatible con todos", () => {
    const pizza = book.recetas.find((x) => x.id === "fun_pizza");
    if (!pizza) return;
    const key = `${WEEK[4]}|cena`;
    const r = run([ANA, BETO], ["cena"], { force: { [key]: "fun_pizza" } });
    const meal = r.days[4].meals.find((m) => m.key === key);
    expect(meal?.recipeId === "fun_pizza").toBe(false);
    expect(r.problems.some((p) => p.includes("no es compatible"))).toBe(true);
    for (const i of Object.values(r.portions.beto ?? {}).flatMap((p) => p.items)) expect(BETO.profile!.blocked.includes(i.foodId)).toBe(false);
  });
  it("comer afuera no genera ingredientes ni compras", () => {
    const key = `${WEEK[2]}|cena`;
    const r = run([ANA, BETO], ["cena"], { eatOut: { [key]: "sushi" } });
    const meal = r.days[2].meals.find((m) => m.key === key)!;
    expect(meal.mode).toBe("afuera");
    expect(meal.totals).toEqual([]);
  });
  it("el ajuste de porción de una persona no cambia la porción de la otra", () => {
    const key = `${WEEK[0]}|almuerzo`;
    const a = run([ANA, BETO], ["almuerzo"]);
    const b = run([ANA, BETO], ["almuerzo"], { portionFactor: { [key]: { ana: 1.3 } } });
    expect(kcal(b.portions.beto[key].items)).toBeCloseTo(kcal(a.portions.beto[key].items), 0);
    expect(kcal(b.portions.ana[key].items)).toBeGreaterThan(kcal(a.portions.ana[key].items));
  });
  it("es determinista con la misma semilla", () => {
    expect(JSON.stringify(run([ANA, BETO]))).toBe(JSON.stringify(run([ANA, BETO])));
  });
});

describe("configuración comercial", () => {
  it("la configuración por defecto es válida, preliminar y sin ventas activas", () => {
    expect(commercialProblems(DEFAULT_COMMERCIAL)).toEqual([]);
    expect(DEFAULT_COMMERCIAL.salesEnabled).toBe(false);
    expect(DEFAULT_COMMERCIAL.tiers.individual.priceClpMonth).toBe(5000);
    expect(DEFAULT_COMMERCIAL.tiers.duo.priceClpMonth).toBe(7990);
    expect(DEFAULT_COMMERCIAL.tiers.familia.priceClpMonth).toBe(12990);
    expect(DEFAULT_COMMERCIAL.tiers.duo.maxMembers).toBe(2);
    expect(DEFAULT_COMMERCIAL.tiers.familia.maxMembers).toBe(4);
  });
  it("rechaza activar ventas o subir el tope de IA del proyecto", () => {
    expect(commercialProblems({ ...DEFAULT_COMMERCIAL, salesEnabled: true }).length).toBeGreaterThan(0);
    expect(commercialProblems({ ...DEFAULT_COMMERCIAL, aiProjectUsdMonth: 80 }).length).toBeGreaterThan(0);
    expect(commercialProblems({}).length).toBeGreaterThan(0);
  });
  it("estima el costo de IA por modalidad como estimación, con tope", () => {
    const est = aiCostEstimate(DEFAULT_COMMERCIAL, { usdPerAnswer: 0.0005, answersPerUserMonth: 120, usdToClp: 950 });
    expect(est.map((e) => e.tier)).toEqual(["individual", "duo", "familia"]);
    for (const e of est) expect(e.marginClp).toBeGreaterThan(0);
  });
  it("estado del grupo: restringido si vence, sobre capacidad si baja de modalidad", () => {
    expect(groupState({ capacity: 2, members: 2, subscriptionStatus: "sin_suscripcion" })).toBe("ok");
    expect(groupState({ capacity: 2, members: 3, subscriptionStatus: "activa" })).toBe("sobre_capacidad");
    expect(groupState({ capacity: 4, members: 2, subscriptionStatus: "vencida" })).toBe("restringido");
    expect(typeof tierFeature(DEFAULT_COMMERCIAL, "duo", DEFAULT_COMMERCIAL.tiers.duo.features[0])).toBe("boolean");
  });
});
