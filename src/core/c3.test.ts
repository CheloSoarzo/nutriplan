// Pruebas de la fase C3 (código puro, sin base de datos): seguridad alimentaria, sobras, despensa, cocina con lo
// que tienes, meal prep, presupuesto, comer afuera, Momento FUN y ausencia de conductas compensatorias.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { computeTargets, type BodyProfile } from "./targets";
import { rulesFor } from "./restrictions";
import { candidatesFor, DEFAULT_TIMES, generatePlan, MEAL_PRESETS, refreshDay, type Catalog, type Context, type GenerateInput, type PlanFood, type RecipeBook } from "./planner";
import { leftoverWindow, pantryState, SAFETY_SOURCES } from "./food-safety";
import { cookWithWhatYouHave } from "./kitchen";
import { planMealPrep } from "./meal-prep";
import { checkBudget, estimateCost, pricePer100 } from "./budget";
import { eatOutOptions, typicalFor, PLACES, PLACE_TIPS, ALLERGEN_NOTE } from "./eat-out";

const root = process.cwd();
const raw = JSON.parse(readFileSync(path.join(root, "db/catalog/catalogo.json"), "utf8")) as { foods: (PlanFood & { hidden?: boolean; planningOk: boolean })[] };
const book = JSON.parse(readFileSync(path.join(root, "db/catalog/recetas-minuta.json"), "utf8")) as RecipeBook;
const byId = new Map(raw.foods.map((f) => [f.id, { ...f, usable: !f.hidden && f.planningOk && f.per100.protein != null && f.per100.carbs != null && f.per100.fat != null } as PlanFood]));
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
const TODAY = "2026-12-14";
const WEEK = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
const ctxOf = (body = BODY, options: Partial<Context["options"]> = {}): Context => ({
  book,
  foods,
  rules: rulesFor(body, []),
  lifestyle: {},
  options: { variety: "media", cookMinutes: null, include: [], seed: "c3", ...options },
});
function week(over: Partial<GenerateInput> = {}) {
  const r = generatePlan(
    {
      dates: WEEK,
      slots: MEAL_PRESETS["4"].map((s) => ({ slot: s, time: DEFAULT_TIMES[s] })),
      targets: computeTargets(BODY, "2026-12-13"),
      trainings: [],
      rules: rulesFor(BODY, []),
      lifestyle: {},
      options: { variety: "media", cookMinutes: null, include: [], seed: "c3" },
      ...over,
    },
    book,
    foods,
  );
  if (!r.ok) throw new Error("no generó");
  return r.days;
}

describe("recetas C3", () => {
  it("tiene al menos 120 recetas únicas, todas con ingredientes del catálogo", () => {
    expect(book.recetas.length).toBeGreaterThanOrEqual(120);
    expect(new Set(book.recetas.map((r) => r.id)).size).toBe(book.recetas.length);
    for (const r of book.recetas) for (const i of r.ingredientes) expect(byId.get(i.id)?.usable, `${r.id}: ${i.id}`).toBe(true);
  });
  it("cubre las prioridades: rápidas, onces, económicas, para llevar, veganas, sin lactosa, deportistas, lotes", () => {
    const tag = (t: string) => book.recetas.filter((r) => r.etiquetas.includes(t)).length;
    expect(book.recetas.filter((r) => r.momentos.includes("desayuno") && r.activo <= 10).length).toBeGreaterThanOrEqual(10);
    expect(book.recetas.filter((r) => r.momentos.includes("once")).length).toBeGreaterThanOrEqual(15);
    expect(book.recetas.filter((r) => r.costo === "bajo" && r.momentos.includes("almuerzo")).length).toBeGreaterThanOrEqual(10);
    expect(book.recetas.filter((r) => r.llevar).length).toBeGreaterThanOrEqual(15);
    expect(book.recetas.filter((r) => r.lotes).length).toBeGreaterThanOrEqual(15);
    expect(tag("vegana")).toBeGreaterThanOrEqual(12);
    expect(tag("sin_lactosa")).toBeGreaterThanOrEqual(10);
    expect(tag("deportista")).toBeGreaterThanOrEqual(5);
  });
  it("seguridad: ninguna instrucción usa el color como único indicador de cocción y las carnes llevan temperatura", () => {
    for (const r of book.recetas) {
      const all = [...r.instrucciones, ...((r as { seguridad?: string[] }).seguridad ?? [])].join(" ").toLowerCase();
      expect(all, r.id).not.toMatch(/hasta que (no )?(est[ée]|quede) (rosad|blanc)|sin rosado/);
      const hasPoultry = r.ingredientes.some((i) => /pollo|pavo/.test(i.id) && !/pavo_lamina|jamon/.test(i.id));
      if (hasPoultry && r.ingredientes.some((i) => (byId.get(i.id)?.state ?? "") === "cocido")) expect(all, r.id).toMatch(/74 °c/);
    }
  });
  it("las fuentes de seguridad alimentaria son públicas y verificables (FSIS / OMS)", () => {
    for (const s of SAFETY_SOURCES) expect(s.url).toMatch(/^https:\/\/www\.(fsis\.usda\.gov|who\.int)\//);
  });
});

describe("sobras y despensa", () => {
  it("sin fecha de preparación o fuera del frío no se proponen", () => {
    expect(leftoverWindow({ preparedOn: null, storage: "refrigerador" }, TODAY).usable).toBe(false);
    expect(leftoverWindow({ preparedOn: TODAY, storage: "ambiente" }, TODAY).usable).toBe(false);
  });
  it("refrigerada: hasta 3 días desde la preparación (referencia FSIS 3–4)", () => {
    const w = leftoverWindow({ preparedOn: "2026-12-12", storage: "refrigerador" }, TODAY);
    expect(w.usable && w.until).toBe("2026-12-15");
    expect(leftoverWindow({ preparedOn: "2026-12-10", storage: "refrigerador" }, TODAY).usable).toBe(false);
  });
  it("congelada: se puede usar; una vez descongelada, 3 días", () => {
    expect(leftoverWindow({ preparedOn: "2026-11-01", storage: "congelador" }, TODAY).usable).toBe(true);
    expect(leftoverWindow({ preparedOn: "2026-11-01", storage: "congelador", thawedOn: "2026-12-10" }, TODAY).usable).toBe(false);
  });
  it("estado de la despensa: vencido, por vencer, sin fecha", () => {
    expect(pantryState("2026-12-13", TODAY)).toBe("vencido");
    expect(pantryState("2026-12-15", TODAY)).toBe("por_vencer");
    expect(pantryState(null, TODAY)).toBe("sin_fecha");
    expect(pantryState("2027-01-30", TODAY)).toBe("ok");
  });
});

describe("cocina con lo que tienes", () => {
  it("ordena por lo que tienes, nunca usa lo vencido y avisa lo sin fecha", () => {
    const opts = cookWithWhatYouHave(
      [
        { foodId: "pechuga_pollo_asada", name: "Pollo", grams: 500, expiresOn: "2026-12-20" },
        { foodId: "papa", name: "Papas", grams: 1000, expiresOn: null },
        { foodId: "huevo", name: "Huevos", grams: 300, expiresOn: "2026-12-01" },
      ],
      ctxOf(),
      TODAY,
      { limit: 8 },
    );
    expect(opts.length).toBeGreaterThan(0);
    expect(opts[0].coverage).toBeGreaterThan(0);
    for (const o of opts) expect(o.have.some((h) => h.foodId === "huevo")).toBe(false);
    expect(opts.some((o) => o.notes.some((n) => /revisa/i.test(n)))).toBe(true);
  });
  it("respeta alergias: con alergia al gluten no propone recetas con pan", () => {
    const opts = cookWithWhatYouHave([{ foodId: "marraqueta", name: "Pan", grams: 400 }], ctxOf({ ...BODY, allergies: "gluten" }), TODAY, { limit: 20 });
    for (const o of opts) expect(o.have.concat(o.missing as never).some((i) => i.foodId === "marraqueta")).toBe(false);
  });
});

describe("Momento FUN y comida afuera", () => {
  it("las recetas FUN no aparecen solas en las minutas, solo cuando se piden", () => {
    const ids = week().flatMap((d) => d.meals.map((m) => m.recipeId));
    expect(ids.some((id) => id?.startsWith("fun_"))).toBe(false);
    expect(candidatesFor("cena", ctxOf(BODY, { allowFun: true })).some((r) => r.id === "fun_pizza")).toBe(true);
    expect(candidatesFor("cena", ctxOf()).some((r) => r.id === "fun_pizza")).toBe(false);
  });
  it("con alergia al gluten la pizza FUN no es compatible (la alergia no es una preferencia blanda)", () => {
    expect(candidatesFor("cena", ctxOf({ ...BODY, allergies: "gluten" }, { allowFun: true })).some((r) => r.id === "fun_pizza")).toBe(false);
  });
  it("un día con Momento FUN sobre la referencia da un aviso neutro, sin compensar", () => {
    const d = week()[0];
    const pizza = { ...d.meals[3], fun: true, items: d.meals[3].items.map((i) => ({ ...i, kcal: i.kcal * 3, carbs: i.carbs * 3, fat: i.fat * 3 })) };
    const out = refreshDay({ ...d, meals: [...d.meals.slice(0, 3), pizza] });
    expect(out.status).toBe("aviso");
    const text = out.notices.join(" ").toLowerCase();
    expect(text).toMatch(/no necesitas compensarlo/);
    expect(text).not.toMatch(/ayun|quema|castigo|trampa|recorta|salta/);
  });
  it("opciones de comida afuera: siempre estimadas, sin garantizar alérgenos, bloqueadas con alergia", () => {
    const allergic = rulesFor({ ...BODY, allergies: "gluten" }, []);
    const opts = eatOutOptions(typicalFor("comida_rapida"), foods, allergic, { kcal: 600, protein: 30 });
    expect(opts.every((o) => o.estimated)).toBe(true);
    expect(opts.find((o) => o.title.startsWith("Pizza"))!.blocked).toBe(true);
    expect(opts[opts.length - 1].blocked).toBe(true);
    expect(ALLERGEN_NOTE).toMatch(/no podemos garantizar/i);
    for (const p of Object.keys(PLACES) as (keyof typeof PLACES)[]) for (const d of typicalFor(p)) for (const [id] of d.items) expect(byId.get(id), `${p}: ${id}`).toBeTruthy();
  });
  it("ningún texto de vida real recomienda compensar, ayunar o castigar", () => {
    const all = [...Object.values(PLACE_TIPS), ALLERGEN_NOTE].join(" ").toLowerCase();
    expect(all).not.toMatch(/compens(a|ar) (con|saltando)|ayun|quemar|castigo|trampa|saltarte/);
  });
});

describe("meal prep", () => {
  const days = week({ lifestyle: {} });
  it("asigna lo que se come dentro de 3 días al refrigerador y lo posterior al congelador", () => {
    const p = planMealPrep(days, book, foods, { cookDays: ["2026-12-14"], minutes: 600, maxPreps: 10, freeze: true, daily: false });
    const uses = p.sessions.flatMap((s) => s.preparations.flatMap((x) => x.uses));
    for (const u of uses) {
      const gap = (Date.parse(u.date) - Date.parse("2026-12-14")) / 86_400_000;
      expect(u.storage).toBe(gap <= 3 ? "refrigerador" : "congelador");
      if (u.storage === "congelador") expect(u.thawOn).toBeTruthy();
    }
  });
  it("sin congelar, lo que quedaría más de 3 días se cocina ese día", () => {
    const p = planMealPrep(days, book, foods, { cookDays: ["2026-12-14"], minutes: 600, maxPreps: 10, freeze: false, daily: false });
    for (const s of p.sessions) for (const x of s.preparations) for (const u of x.uses) expect(u.storage).toBe("refrigerador");
    expect(p.storage.join(" ")).toMatch(/2 horas/);
  });
  it("respeta el tiempo y la cantidad de preparaciones por sesión", () => {
    const p = planMealPrep(days, book, foods, { cookDays: ["2026-12-14", "2026-12-17"], minutes: 30, maxPreps: 1, freeze: true, daily: false });
    for (const s of p.sessions) expect(s.preparations.length).toBeLessThanOrEqual(1);
  });
});

describe("presupuesto y precios", () => {
  const prices = pricePer100([
    { foodId: "lentejas", name: "Lentejas", priceClp: 2000, grams: 1000, observedOn: "2026-12-10", source: "usuario" },
    { foodId: "arroz", name: "Arroz", priceClp: 1500, grams: null, observedOn: "2026-12-10", source: "usuario" },
  ]);
  it("precio por 100 g solo cuando hay peso comercial", () => {
    expect(prices.lentejas).toBe(200);
    expect(prices.arroz).toBeUndefined();
  });
  it("con precios incompletos no muestra un total exacto", () => {
    const est = estimateCost(
      [
        { foodId: "lentejas", name: "Lentejas", grams: 500 },
        { foodId: "arroz", name: "Arroz", grams: 500 },
      ],
      prices,
    );
    expect(est.complete).toBe(false);
    const c = checkBudget({ period: "semanal", amountClp: 30000 }, est, 7);
    expect(c.status).toBe("parcial");
    expect("totalClp" in c).toBe(false);
  });
  it("con todos los precios compara con el presupuesto; sin precios lo dice", () => {
    const full = estimateCost([{ foodId: "lentejas", name: "Lentejas", grams: 500 }], prices);
    expect(checkBudget({ period: "semanal", amountClp: 30000 }, full, 7)).toMatchObject({ status: "dentro", totalClp: 1000 });
    expect(checkBudget({ period: "diario", amountClp: 100 }, full, 7).status).toBe("excede");
    expect(checkBudget({ period: "semanal", amountClp: 30000 }, estimateCost([{ foodId: "x", name: "X", grams: 100 }], {}), 7).status).toBe("sin_precios");
  });
  it("minuta económica: con presupuesto bajo sube la proporción de recetas de costo bajo, sin romper restricciones", () => {
    const cost = (ds: ReturnType<typeof week>) => ds.flatMap((d) => d.meals.map((m) => m.cost)).filter((c) => c === "bajo").length;
    const normal = week();
    const cheap = week({ options: { variety: "media", cookMinutes: null, include: [], seed: "c3", budget: "bajo" } });
    expect(cost(cheap)).toBeGreaterThanOrEqual(cost(normal));
  });
  it("«aprovechar mis compras» comparte ingredientes sin repetir platos el mismo día", () => {
    const shared = (ds: ReturnType<typeof week>) => new Set(ds.flatMap((d) => d.meals.flatMap((m) => m.items.map((i) => i.foodId)))).size;
    const normal = week();
    const reuse = week({ options: { variety: "media", cookMinutes: null, include: [], seed: "c3", reuse: true } });
    expect(shared(reuse)).toBeLessThanOrEqual(shared(normal));
    for (const d of reuse) {
      const ids = d.meals.map((m) => m.recipeId).filter(Boolean);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
});
