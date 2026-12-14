// Fase C3 contra PostgreSQL real: despensa, sobras, precios, presupuesto, compras conectadas a la despensa, cocina
// con lo que tienes, comer afuera, Momento FUN, cambios de entrenamiento, meal prep, protección del diario,
// concurrencia, aislamiento entre cuentas, exportación y borrado. Todo sin IA.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { addDays, localDate } from "@/core/dates";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const TODAY = localDate();
const OUT = process.env.C3_DIR ?? "/tmp/c3";
const log = (line: string) => appendFileSync(`${OUT}/mediciones.txt`, `${new Date().toISOString()} ${process.env.TEST_DATABASE_URL?.split("/").pop()} ${line}\n`);

const BODY = {
  name: "Vale Prueba",
  birthDate: "1994-07-02",
  sex: "femenino",
  heightCm: 162,
  weightKg: 60,
  goal: "Comer mejor",
  sports: ["Running"],
  restrictions: [],
  allergies: "",
  dislikes: "",
  mealsPerDay: "4",
  health: [],
  competition: null,
  updatedAt: "2026-12-01T10:00:00.000Z",
};

suite("fase C3 (PostgreSQL)", () => {
  const A = `c3_a_${Date.now()}`;
  const B = `c3_b_${Date.now()}`;
  let planId = "";
  let version = 1;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    for (const id of [A, B]) await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [id]);
    const { patchState } = await import("./user-state");
    await patchState(A, { body: BODY, lifestyle: { cookTime: "30" } });
    await patchState(B, { body: { ...BODY, name: "Otra", allergies: "gluten" } });
    mkdirSync(OUT, { recursive: true });
    const { generate } = await import("./plans");
    const r = await generate(A, { period: "semana", start: TODAY, idempotencyKey: "c3-gen-000001" }, TODAY);
    planId = r.plan.id;
    version = r.plan.version;
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [[A, B]]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  const mealLogCount = async (u: string) => {
    const { asUser } = await import("./db");
    return asUser(u, async (c) => (await c.query<{ n: number }>("select count(*)::int as n from app.meal_log")).rows[0].n);
  };

  describe("despensa", () => {
    let id = "";
    it("agrega del catálogo con idempotencia, con nombre del catálogo y sin descontar nada", async () => {
      const { addPantryItem } = await import("./real-life");
      const a = await addPantryItem(A, { foodId: "papa", quantity: 1000, unit: "g", expiresOn: addDays(TODAY, 10), location: "despensa", idempotencyKey: "pan-key-0001" }, TODAY);
      expect(a.duplicate).toBe(false);
      expect(a.item).toMatchObject({ foodId: "papa", quantity: 1000, unit: "g", status: "disponible", source: "catalogo" });
      id = a.item.id;
      const dup = await addPantryItem(A, { foodId: "papa", quantity: 1000, idempotencyKey: "pan-key-0001" }, TODAY);
      expect(dup.duplicate).toBe(true);
      expect(dup.item.id).toBe(id);
      // Manual, sin catálogo; un id inexistente se rechaza; cantidad cero se rechaza.
      await addPantryItem(A, { name: "Pebre de la casa", unit: "g" }, TODAY);
      await expect(addPantryItem(A, { foodId: "no_existe_xyz" }, TODAY)).rejects.toMatchObject({ status: 422 });
      await expect(addPantryItem(A, { name: "Leche", quantity: 0 }, TODAY)).rejects.toMatchObject({ status: 422 });
    });
    it("un alimento vencido queda marcado y no cuenta como disponible para el motor", async () => {
      const { addPantryItem, getPantry, kitchenOptions } = await import("./real-life");
      await addPantryItem(A, { foodId: "huevo", quantity: 300, expiresOn: addDays(TODAY, -2) }, TODAY);
      await addPantryItem(A, { foodId: "pechuga_pollo_asada", quantity: 400, expiresOn: addDays(TODAY, 3), location: "refrigerador" }, TODAY);
      const p = await getPantry(A, TODAY);
      expect(p.items.find((i) => i.foodId === "huevo")!.state).toBe("vencido");
      const k = await kitchenOptions(A, { limit: 8 }, TODAY);
      expect(k.expired.join(" ")).toMatch(/Huevo/);
      expect(k.options.length).toBeGreaterThan(0);
      for (const o of k.options) expect(o.have.some((h) => h.foodId === "huevo")).toBe(false);
    });
    it("editar con versión: un cambio simultáneo da conflicto (409)", async () => {
      const { updatePantryItem } = await import("./real-life");
      const [x, y] = await Promise.allSettled([updatePantryItem(A, id, { version: 1, quantity: 800 }), updatePantryItem(A, id, { version: 1, quantity: 600 })]);
      const statuses = [x, y].map((r) => (r.status === "fulfilled" ? 200 : (r.reason as { status: number }).status)).sort();
      expect(statuses).toEqual([200, 409]);
      const used = await updatePantryItem(A, id, { version: 2, status: "usado" });
      expect(used.status).toBe("usado");
    });
    it("aislamiento: B no ve ni cambia la despensa de A", async () => {
      const { getPantry, updatePantryItem, deletePantryItem } = await import("./real-life");
      expect((await getPantry(B, TODAY)).items).toEqual([]);
      await expect(updatePantryItem(B, id, { version: 3, quantity: 1 })).rejects.toMatchObject({ status: 404 });
      expect(await deletePantryItem(B, id)).toBe(false);
    });
  });

  describe("sobras", () => {
    it("se guardan con fecha y lugar; sin fecha o fuera del frío no se proponen", async () => {
      const { addLeftover, updateLeftover } = await import("./real-life");
      const { getPlan } = await import("./plans");
      const recipe = (await getPlan(A, planId))!.days[0].meals.find((m) => m.recipeId)!.recipeId!;
      const a = await addLeftover(A, { recipeId: recipe, portions: 2, preparedOn: TODAY, storage: "refrigerador", idempotencyKey: "sob-key-0001" }, TODAY);
      expect(a.leftover.window).toMatchObject({ usable: true, until: addDays(TODAY, 3) });
      const amb = await addLeftover(A, { name: "Arroz", preparedOn: TODAY, storage: "ambiente" }, TODAY);
      expect(amb.leftover.window.usable).toBe(false);
      const noDate = await addLeftover(A, { name: "Guiso", preparedOn: null, storage: "refrigerador" }, TODAY);
      expect(noDate.leftover.window.usable).toBe(false);
      await expect(addLeftover(A, { name: "Futuro", preparedOn: addDays(TODAY, 1), storage: "refrigerador" }, TODAY)).rejects.toMatchObject({ status: 422 });
      const frozen = await addLeftover(A, { name: "Porotos", preparedOn: addDays(TODAY, -20), storage: "congelador" }, TODAY);
      expect(frozen.leftover.window.usable).toBe(true);
      const thawed = await updateLeftover(A, frozen.leftover.id, { version: 1, thawedOn: TODAY }, TODAY);
      expect(thawed.window).toMatchObject({ usable: true, until: addDays(TODAY, 3) });
      const excluded = await updateLeftover(A, a.leftover.id, { version: 1, excludeFromPlan: true }, TODAY);
      expect(excluded.excludeFromPlan).toBe(true);
      const dup = await addLeftover(A, { recipeId: recipe, preparedOn: TODAY, storage: "refrigerador", idempotencyKey: "sob-key-0001" }, TODAY);
      expect(dup.duplicate).toBe(true);
    });
  });

  describe("precios, presupuesto y compras", () => {
    it("los precios son solo de la persona; una «fuente» exige referencia", async () => {
      const { addPrice, getPrices } = await import("./real-life");
      await addPrice(A, { foodId: "papa_cruda", priceClp: 1490, grams: 2000, unitLabel: "malla 2 kg", store: "Feria" }, TODAY);
      await expect(addPrice(A, { foodId: "papa", priceClp: 1000, source: "fuente" }, TODAY)).rejects.toMatchObject({ status: 422 });
      await expect(addPrice(A, { foodId: "papa", priceClp: 10.5 }, TODAY)).rejects.toMatchObject({ status: 422 });
      expect((await getPrices(A)).prices).toHaveLength(1);
      expect((await getPrices(B)).prices).toHaveLength(0);
    });
    it("presupuesto con versión: el segundo cambio con versión vieja da conflicto", async () => {
      const { putBudget } = await import("./real-life");
      const b = (await putBudget(A, { period: "semanal", amountClp: 35000 }))!;
      expect(b).toMatchObject({ period: "semanal", amountClp: 35000, version: 1 });
      await putBudget(A, { period: "semanal", amountClp: 30000, version: 1 });
      await expect(putBudget(A, { period: "semanal", amountClp: 20000, version: 1 })).rejects.toMatchObject({ status: 409 });
    });
    it("la lista muestra lo disponible en la despensa, lo que falta y un costo sin total inventado", async () => {
      const { getShopping, updateShoppingItem } = await import("./plans");
      const { addPantryItem } = await import("./real-life");
      const s0 = await getShopping(A, planId, TODAY);
      const item = s0.items.find((i) => !i.manual && i.foodId && i.needed && i.basis === "g")!;
      await addPantryItem(A, { foodId: item.foodId!, quantity: Math.round(item.needed! / 2), unit: "g" }, TODAY);
      const s1 = await getShopping(A, planId, TODAY);
      const same = s1.items.find((i) => i.id === item.id)!;
      expect(same.available).toBeGreaterThan(0);
      expect(same.missing).toBeCloseTo(item.needed! - Math.round(item.needed! / 2), 0);
      // Con la mayoría sin precio: «parcial», sin total exacto.
      expect(["parcial", "sin_precios"]).toContain(s1.cost!.check.status);
      expect("totalClp" in s1.cost!.check).toBe(false);
      // Un precio anotado en la lista cuenta tal cual.
      const priced = await updateShoppingItem(A, item.id, { version: same.version, priceClp: 2500, buyText: "1 bolsa" });
      expect(priced).toMatchObject({ priceClp: 2500, buyText: "1 bolsa" });
      const s2 = await getShopping(A, planId, TODAY);
      expect(s2.cost!.knownClp).toBeGreaterThanOrEqual(2500);
    });
    it("lo comprado pasa a la despensa una sola vez y no se da por consumido", async () => {
      const { getShopping, updateShoppingItem, transferToPantry } = await import("./plans");
      const s = await getShopping(A, planId, TODAY);
      const two = s.items.filter((i) => !i.manual && i.foodId).slice(0, 2);
      for (const it of two) await updateShoppingItem(A, it.id, { version: it.version, checked: true });
      const before = await mealLogCount(A);
      const r = await transferToPantry(A, planId, null, TODAY);
      expect(r.moved).toHaveLength(2);
      expect((await transferToPantry(A, planId, null, TODAY)).moved).toHaveLength(0);
      expect(await mealLogCount(A)).toBe(before);
      const { getPantry } = await import("./real-life");
      expect((await getPantry(A, TODAY)).items.filter((i) => i.source === "compras")).toHaveLength(2);
      // B no puede pasar compras de A.
      expect((await transferToPantry(B, planId, null, TODAY)).moved).toHaveLength(0);
    });
  });

  describe("cambios de la minuta en la vida real", () => {
    const cur = async () => {
      const { getPlan } = await import("./plans");
      return (await getPlan(A, planId))!;
    };
    it("no tengo tiempo: opciones rápidas y cambio de varias comidas con confirmación", async () => {
      const { alternatives, applyOp } = await import("./plans");
      const p = await cur();
      const meal = p.days[1].meals.find((m) => m.slot === "cena" || m.slot === "almuerzo")!;
      const ref = p.days[1].refs[p.days[1].meals.indexOf(meal)];
      const alts = await alternatives(A, ref, { maxActive: 10 }, TODAY);
      for (const o of alts.meals) expect(o.activeMinutes).toBeLessThanOrEqual(10);
      const carry = await alternatives(A, ref, { maxActive: 20, portable: true }, TODAY);
      expect(carry.meals.length).toBeGreaterThan(0);
      const swaps = [{ date: p.days[1].date, idx: meal.idx, recipeId: alts.meals[0].recipeId }];
      const pre = await applyOp(A, planId, { op: "swap_meals", swaps, baseVersion: p.version, preview: true }, TODAY);
      expect(pre.preview!.changes[0]).toContain("→");
      expect((await cur()).version).toBe(p.version); // la vista previa no guarda
      const done = await applyOp(A, planId, { op: "swap_meals", swaps, baseVersion: p.version, opKey: "c3-swaps-0001" }, TODAY);
      expect(done.plan.version).toBe(p.version + 1);
      version = done.plan.version;
    });
    it("Momento FUN: se agrega bloqueado, con nota neutra, sin tocar las otras comidas", async () => {
      const { applyOp } = await import("./plans");
      const p = await cur();
      const d = p.days[2];
      const cena = d.meals.find((m) => m.slot === "cena")!;
      const others = d.meals.filter((m) => m !== cena).map((m) => JSON.stringify(m.items));
      const r = await applyOp(A, planId, { op: "fun", date: d.date, idx: cena.idx, recipeId: "fun_pizza", baseVersion: p.version }, TODAY);
      const day = r.plan.days.find((x) => x.date === d.date)!;
      const fun = day.meals.find((m) => m.idx === cena.idx)!;
      expect(fun).toMatchObject({ fun: true, locked: true, recipeId: "fun_pizza" });
      expect(day.meals.filter((m) => m.idx !== cena.idx).map((m) => JSON.stringify(m.items))).toEqual(others);
      const words = [fun.note ?? "", ...day.notices].join(" ").toLowerCase();
      expect(words).not.toMatch(/trampa|castigo|ayun|quema|recorta|compensa con/);
      // Para alguien con alergia al gluten la pizza no se acepta (B no tiene minuta: se prueba la regla en el motor).
    });
    it("voy a comer afuera: estimación con platos tipo y el menú escrito; luego se marca en la minuta", async () => {
      const { eatOut } = await import("./real-life");
      const { applyOp } = await import("./plans");
      const p = await cur();
      const d = p.days[3];
      const lunch = d.meals.find((m) => m.slot === "almuerzo")!;
      const ref = d.refs[d.meals.indexOf(lunch)];
      const typical = await eatOut(A, { place: "casino", ref }, TODAY);
      expect(typical.options.length).toBeGreaterThan(0);
      expect(typical.options.every((o) => o.estimated)).toBe(true);
      expect(typical.notes.join(" ")).toMatch(/no podemos garantizar/i);
      const menu = await eatOut(A, { place: "restaurante", menu: "lentejas, pollo asado, xyzzy plato raro" }, TODAY);
      expect(menu.unmatched).toContain("xyzzy plato raro");
      expect(menu.matched.length).toBeGreaterThan(0);
      const o = typical.options[0];
      const r = await applyOp(A, planId, { op: "eat_out", date: d.date, idx: lunch.idx, place: "casino", title: o.title, items: o.items.map((i) => ({ foodId: i.foodId, grams: i.grams })), baseVersion: p.version }, TODAY);
      const m = r.plan.days.find((x) => x.date === d.date)!.meals.find((x) => x.idx === lunch.idx)!;
      expect(m.eatOut).toEqual({ place: "casino", estimated: true });
      expect(m.title).toContain("Afuera");
      await expect(eatOut(A, { place: "marte" }, TODAY)).rejects.toMatchObject({ status: 422 });
    });
    it("lo ya registrado en el diario no se cambia ni se regenera", async () => {
      const { applyOp, getPlan } = await import("./plans");
      const { createMeal } = await import("./meals");
      const p = await cur();
      const d = p.days[0];
      const meal = d.meals[0];
      await createMeal(A, { date: d.date, time: meal.time, slot: meal.slot === "colacion" ? "colacion" : meal.slot, origin: "plan", plannedMealId: d.refs[0], idempotencyKey: "c3-log-000001" } as never, d.date);
      const logs = await mealLogCount(A);
      await expect(applyOp(A, planId, { op: "fun", date: d.date, idx: meal.idx, recipeId: "fun_helado", baseVersion: p.version }, TODAY)).rejects.toMatchObject({ status: 409 });
      await expect(applyOp(A, planId, { op: "swap_meal", date: d.date, idx: meal.idx, recipeId: "avena_platano", baseVersion: p.version }, TODAY)).rejects.toMatchObject({ status: 409 });
      const r = await applyOp(A, planId, { op: "regenerate", from: TODAY, budget: "bajo", reuse: true, baseVersion: p.version }, TODAY);
      const after = r.plan.days[0].meals.find((m) => m.idx === meal.idx)!;
      expect(after.items).toEqual(meal.items);
      // El Momento FUN (bloqueado) se mantiene.
      expect(r.plan.days[2].meals.some((m) => m.fun)).toBe(true);
      expect(await mealLogCount(A)).toBe(logs);
      expect((await getPlan(A, planId))!.version).toBe(p.version + 1);
    });
    it("cambió mi entrenamiento: vista previa sin escribir; al confirmar cambia la referencia y se guarda una vez", async () => {
      const { applyOp } = await import("./plans");
      const { getState } = await import("./user-state");
      const p = await cur();
      const d = p.days[4];
      const body = { op: "training", date: d.date, trainings: [{ sport: "Running", time: "07:00", durationMin: 120, rpe: 6 }], baseVersion: p.version };
      const pre = await applyOp(A, planId, { ...body, preview: true }, TODAY);
      expect(pre.preview!.after[0].target.kcal).toBeGreaterThan(pre.preview!.before[0].target.kcal);
      const st0 = await getState(A);
      expect(((st0.trainings ?? []) as { date: string }[]).length).toBe(0);
      await applyOp(A, planId, { ...body, opKey: "c3-train-0001" }, TODAY);
      const st1 = await getState(A);
      expect(((st1.trainings ?? []) as { date: string }[]).filter((t) => t.date === d.date)).toHaveLength(1);
      // Descanso: quita el entrenamiento planificado del día (sin duplicar) y baja la referencia.
      const p2 = await cur();
      const rest = await applyOp(A, planId, { op: "training", date: d.date, trainings: [], baseVersion: p2.version }, TODAY);
      expect(rest.plan.days[4].target.kcal).toBeLessThan(pre.preview!.after[0].target.kcal);
      expect((((await getState(A)).trainings ?? []) as { date: string }[]).filter((t) => t.date === d.date)).toHaveLength(0);
      // Hacia atrás no se cambia (día pasado o fuera de la minuta).
      await expect(applyOp(A, planId, { op: "training", date: addDays(TODAY, -1), trainings: [], baseVersion: rest.plan.version }, TODAY)).rejects.toMatchObject({ status: expect.any(Number) });
    });
    it("versión vieja da conflicto; B no puede cambiar la minuta de A", async () => {
      const { applyOp } = await import("./plans");
      await expect(applyOp(A, planId, { op: "regenerate", baseVersion: version }, TODAY)).rejects.toMatchObject({ status: 409 });
      await expect(applyOp(B, planId, { op: "regenerate", baseVersion: 1 }, TODAY)).rejects.toMatchObject({ status: 404 });
    });
  });

  describe("meal prep", () => {
    it("vista previa, guardado idempotente y última guardada; sin IA", async () => {
      const { mealPrep, lastMealPrep } = await import("./real-life");
      const body = { plan: planId, cookDays: [TODAY, addDays(TODAY, 3)], minutes: 120, maxPreps: 4, freeze: true, daily: false, idempotencyKey: "prep-key-0001" };
      const t0 = Date.now();
      const pre = await mealPrep(A, body, {}, TODAY);
      log(`[medición] meal prep (vista previa): ${Date.now() - t0} ms`);
      expect(pre.id).toBeNull();
      const s = await mealPrep(A, body, { save: true }, TODAY);
      expect(s.id).toBeTruthy();
      const again = await mealPrep(A, body, { save: true }, TODAY);
      expect(again).toMatchObject({ id: s.id, duplicate: true });
      expect((await lastMealPrep(A))!.id).toBe(s.id);
      expect(await lastMealPrep(B)).toBeNull();
      await expect(mealPrep(A, { ...body, cookDays: [addDays(TODAY, 40)] }, {}, TODAY)).rejects.toMatchObject({ status: 422 });
      await expect(mealPrep(B, { plan: planId, cookDays: [TODAY], minutes: 60 }, {}, TODAY)).rejects.toMatchObject({ status: 404 });
    });
  });

  it("PDF: los cuatro formatos (A, D compacto, B refrigerador, C supermercado), en color y blanco y negro, y meal prep", async () => {
    const { pdfData } = await import("./plans");
    const { renderPlanPdf, renderPrepPdf } = await import("./plan-pdf");
    const { mealPrep } = await import("./real-life");
    mkdirSync(`${OUT}/pdf`, { recursive: true });
    const data = (await pdfData(A, planId, undefined, true, TODAY))!;
    const base = { name: data.name, kcal: true, macros: true, times: true, equivalences: true, shopping: false, qr: true, appUrl: "https://eat4fun.cl", generatedAt: "13-12-2026 09:00", bw: false };
    const cases = [
      ["A-detallada", { ...base, format: "a" as const }],
      ["A-detallada-con-compras", { ...base, format: "a" as const, shopping: true }],
      ["A-detallada-sin-kcal-bn", { ...base, format: "a" as const, kcal: false, macros: false, bw: true, name: null }],
      ["D-compacta", { ...base, format: "d" as const }],
      ["D-compacta-bn-sin-kcal", { ...base, format: "d" as const, bw: true, kcal: false }],
      ["B-refrigerador", { ...base, format: "b" as const }],
      ["B-refrigerador-bn", { ...base, format: "b" as const, bw: true, kcal: false }],
      ["C-supermercado", { ...base, format: "c" as const }],
      ["C-supermercado-bn", { ...base, format: "c" as const, bw: true }],
    ] as const;
    for (const [name, o] of cases) {
      const t0 = Date.now();
      const pdf = await renderPlanPdf(data.plan, o, data.pdf);
      log(`[medición] PDF ${name}: ${Date.now() - t0} ms, ${Math.round(pdf.length / 1024)} KB`);
      writeFileSync(`${OUT}/pdf/${name}.pdf`, pdf);
      const text = execFileSync("pdftotext", ["-layout", `${OUT}/pdf/${name}.pdf`, "-"]).toString();
      expect(text).toContain("Página 1 de");
      expect(text).not.toMatch(/rosad[oa]s?|comida trampa/i);
      if (name.startsWith("A")) expect(text).toMatch(/74 °C/);
      if (name.startsWith("D")) expect(text).toContain("compacta");
      if (name.includes("sin-kcal")) expect(text).not.toMatch(/\bkcal\b/);
      const pages = Number(execFileSync("pdfinfo", [`${OUT}/pdf/${name}.pdf`]).toString().match(/Pages:\s+(\d+)/)![1]);
      if (name.startsWith("B")) expect(pages).toBeLessThanOrEqual(2);
      if (name.startsWith("D")) expect(pages).toBeLessThanOrEqual(4);
    }
    const prep = await mealPrep(A, { plan: planId, cookDays: [TODAY, addDays(TODAY, 3)], minutes: 150, maxPreps: 4, freeze: true }, {}, TODAY);
    const t0 = Date.now();
    const pdf = await renderPrepPdf(prep.result, { bw: false, name: "Vale Prueba", generatedAt: "13-12-2026 09:00", planId, version: prep.version, start: prep.start, end: prep.end, inputs: prep.inputs });
    log(`[medición] PDF meal prep: ${Date.now() - t0} ms, ${Math.round(pdf.length / 1024)} KB`);
    writeFileSync(`${OUT}/pdf/E-meal-prep.pdf`, pdf);
    const text = execFileSync("pdftotext", ["-layout", `${OUT}/pdf/E-meal-prep.pdf`, "-"]).toString();
    expect(text).toContain("Meal prep");
    expect(text).toMatch(/Conservación/);
    expect(text).toMatch(/2 horas/);
  }, 90_000);

  it("RLS forzada: como B, las tablas nuevas no muestran filas de A", async () => {
    const { asUser } = await import("./db");
    await asUser(B, async (c) => {
      for (const t of ["pantry_item", "leftover", "food_price", "food_budget", "meal_prep"]) {
        const n = await c.query<{ n: number }>(`select count(*)::int as n from app.${t}`);
        expect(n.rows[0].n, t).toBe(0);
      }
      // Ni siquiera escribiendo el user_id de A a mano.
      await expect(c.query("insert into app.pantry_item (user_id, name) values ($1, 'x')", [A])).rejects.toThrow();
    });
  });

  it("exportar incluye lo nuevo (v5); eliminar la cuenta lo borra todo", async () => {
    const { exportAccount, deleteAccount } = await import("./account");
    const x = (await exportAccount(A)) as Record<string, unknown>;
    expect(x.formato).toBe("eat4fun-exportacion-v6");
    expect((x.despensa as unknown[]).length).toBeGreaterThan(3);
    expect((x.sobras as unknown[]).length).toBeGreaterThan(2);
    expect((x.precios_propios as unknown[]).length).toBe(1);
    expect(x.presupuesto).toMatchObject({ periodo: "semanal" });
    expect((x.meal_prep as unknown[]).length).toBe(1);
    const { db } = await import("./db");
    await deleteAccount(A);
    for (const t of ["pantry_item", "leftover", "food_price", "food_budget", "meal_prep", "meal_plan", "shopping_item"]) {
      const n = await db().query<{ n: number }>(`select count(*)::int as n from app.${t} where user_id = $1`, [A]);
      expect(n.rows[0].n, t).toBe(0);
    }
  });
});
