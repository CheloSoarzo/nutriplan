// Fase C2 contra PostgreSQL real: minutas persistentes, versiones, concurrencia, idempotencia, lista de compras,
// «Me la comí tal cual» desde la minuta, PDFs, peso de unidades, exportación, borrado y aislamiento entre cuentas.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { addDays, localDate } from "@/core/dates";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const TODAY = localDate();
const OUT = process.env.C2_PDF_DIR ?? "/tmp/c2-pdf";
const log = (line: string) => appendFileSync(`${OUT}/mediciones.txt`, `${new Date().toISOString()} ${process.env.TEST_DATABASE_URL?.split("/").pop()} ${line}\n`);

const BODY = {
  name: "Camila Prueba",
  birthDate: "1992-03-10",
  sex: "femenino",
  heightCm: 164,
  weightKg: 61,
  goal: "Comer mejor",
  sports: [],
  restrictions: [],
  allergies: "",
  dislikes: "",
  mealsPerDay: "4",
  health: [],
  competition: null,
  updatedAt: "2026-12-01T10:00:00.000Z",
};

suite("fase C2 (PostgreSQL)", () => {
  const A = `c2_a_${Date.now()}`;
  const B = `c2_b_${Date.now()}`;
  const monday = (() => {
    const d = new Date(`${addDays(TODAY, 1)}T12:00:00Z`);
    return addDays(addDays(TODAY, 1), (8 - d.getUTCDay()) % 7);
  })();
  let planId = "";

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    for (const id of [A, B]) {
      await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [id]);
    }
    const { patchState } = await import("./user-state");
    await patchState(A, { body: BODY, lifestyle: { cookTime: "30", budget: "bajo" } });
    await patchState(B, { body: { ...BODY, name: "Otra" } });
    mkdirSync(OUT, { recursive: true });
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [[A, B]]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("genera una semana, la guarda con su versión 1 y es idempotente", async () => {
    const { generate } = await import("./plans");
    const t0 = Date.now();
    const r = await generate(A, { period: "semana", start: monday, idempotencyKey: "gen-key-00000001" }, TODAY);
    const ms = Date.now() - t0;
    expect(r.duplicate).toBe(false);
    expect(r.plan.days).toHaveLength(7);
    expect(r.plan.version).toBe(1);
    expect(r.plan.days[0].refs[0]).toMatch(/^pl-[0-9a-f-]{36}-v1-\d{4}-\d{2}-\d{2}-0$/);
    // Lo guardado incluye lo que se usó para generarla (objetivos, restricciones, opciones).
    expect(r.plan.inputs).toMatchObject({ options: { variety: "media", cookMinutes: 30 } });
    planId = r.plan.id;
    const again = await generate(A, { period: "semana", start: monday, idempotencyKey: "gen-key-00000001" }, TODAY);
    expect(again.duplicate).toBe(true);
    expect(again.plan.id).toBe(planId);
    log(`[medición] generar semana: ${ms} ms`);
    expect(ms).toBeLessThan(5000);
  });

  it("15 días y mes (28 días) también se generan", async () => {
    const { generate } = await import("./plans");
    const q = await generate(A, { period: "quincena", start: monday }, TODAY);
    expect(q.plan.days).toHaveLength(15);
    const t0 = Date.now();
    const m = await generate(A, { period: "mes", start: monday }, TODAY);
    log(`[medición] generar mes: ${Date.now() - t0} ms`);
    expect(m.plan.days).toHaveLength(28);
    // La minuta más reciente manda en los días que se superponen; la semana sigue visible en el historial.
    const { listPlans, archivePlan } = await import("./plans");
    expect((await listPlans(A)).length).toBe(3);
    await archivePlan(A, q.plan.id);
    await archivePlan(A, m.plan.id);
  });

  it("cambio puntual: vista previa sin guardar, luego nueva versión sin regenerar el resto", async () => {
    const { applyOp, getPlan, alternatives } = await import("./plans");
    const before = (await getPlan(A, planId))!;
    const day = before.days[2];
    const lunch = day.meals.find((m) => m.slot === "almuerzo")!;
    const alts = await alternatives(A, day.refs[day.meals.indexOf(lunch)], {}, TODAY);
    expect(alts.meals.length).toBeGreaterThan(2);
    const pick = alts.meals[0];
    const prev = await applyOp(A, planId, { op: "swap_meal", date: day.date, idx: lunch.idx, recipeId: pick.recipeId, baseVersion: 1, preview: true }, TODAY);
    expect(prev.preview!.after[0].meals.find((m) => m.idx === lunch.idx)!.recipeId).toBe(pick.recipeId);
    expect((await getPlan(A, planId))!.version).toBe(1); // la vista previa no guarda
    const t0 = Date.now();
    const done = await applyOp(A, planId, { op: "swap_meal", date: day.date, idx: lunch.idx, recipeId: pick.recipeId, baseVersion: 1, opKey: "op-key-00000001" }, TODAY);
    log(`[medición] cambiar una comida: ${Date.now() - t0} ms`);
    expect(done.plan.version).toBe(2);
    // Los demás días y comidas no cambian.
    for (const d of done.plan.days)
      for (const m of d.meals) if (!(d.date === day.date && m.idx === lunch.idx)) expect(m.items).toEqual(before.days.find((x) => x.date === d.date)!.meals.find((x) => x.idx === m.idx)!.items);
    // Repetir la misma operación (doble toque) no crea otra versión.
    const dup = await applyOp(A, planId, { op: "swap_meal", date: day.date, idx: lunch.idx, recipeId: pick.recipeId, baseVersion: 1, opKey: "op-key-00000001" }, TODAY);
    expect(dup.duplicate).toBe(true);
    expect(dup.plan.version).toBe(2);
  });

  it("concurrencia: un dispositivo con la versión vieja recibe 409", async () => {
    const { applyOp, PlanError } = await import("./plans");
    const p = await import("./plans").then((m) => m.getPlan(A, planId));
    const d = p!.days[0];
    const e = await applyOp(A, planId, { op: "time", date: d.date, idx: 0, time: "07:30", baseVersion: 1 }, TODAY).catch((x) => x);
    expect(e).toBeInstanceOf(PlanError);
    expect(e.status).toBe(409);
    expect(e.extra.currentVersion).toBe(2);
  });

  it("intercambio de ingrediente, porción, horario, bloqueo, regenerar y restaurar", async () => {
    const { applyOp, getPlan, alternatives } = await import("./plans");
    let p = (await getPlan(A, planId))!;
    const d = p.days[0];
    // Cambiar un ingrediente por un equivalente de su grupo
    let target: { ref: string; idx: number; item: number; foodId: string } | null = null;
    for (const [mi, m] of d.meals.entries()) {
      const a = await alternatives(A, d.refs[mi], {}, TODAY);
      const f = a.foods.find((x) => x.options.length);
      if (f) {
        target = { ref: d.refs[mi], idx: m.idx, item: f.item, foodId: f.options[0].foodId };
        break;
      }
    }
    expect(target).not.toBeNull();
    let r = await applyOp(A, planId, { op: "swap_food", date: d.date, idx: target!.idx, item: target!.item, foodId: target!.foodId, baseVersion: p.version }, TODAY);
    expect(r.plan.days[0].meals.find((m) => m.idx === target!.idx)!.items[target!.item].foodId).toBe(target!.foodId);
    // Porción de una comida
    const kcal0 = r.plan.days[0].meals[0].totals.kcal;
    r = await applyOp(A, planId, { op: "portion", date: d.date, idx: r.plan.days[0].meals[0].idx, factor: 1.25, baseVersion: r.plan.version }, TODAY);
    expect(r.plan.days[0].meals[0].totals.kcal).toBeGreaterThan(kcal0);
    // Horario
    r = await applyOp(A, planId, { op: "time", date: d.date, idx: r.plan.days[0].meals[0].idx, time: "07:15", baseVersion: r.plan.version }, TODAY);
    expect(r.plan.days[0].meals[0].time).toBe("07:15");
    // Bloquear la cena y regenerar la semana: la cena bloqueada queda intacta.
    const dinner = r.plan.days[1].meals[r.plan.days[1].meals.length - 1];
    r = await applyOp(A, planId, { op: "lock", date: r.plan.days[1].date, idx: dinner.idx, locked: true, baseVersion: r.plan.version }, TODAY);
    const regen = await applyOp(A, planId, { op: "regenerate", baseVersion: r.plan.version }, TODAY);
    const kept = regen.plan.days[1].meals.find((m) => m.idx === dinner.idx)!;
    expect(kept.items).toEqual(dinner.items);
    expect(kept.locked).toBe(true);
    // Regenerar un día no toca los otros
    const one = await applyOp(A, planId, { op: "regenerate_day", date: regen.plan.days[4].date, baseVersion: regen.plan.version }, TODAY);
    expect(one.plan.days[3]).toEqual({ ...regen.plan.days[3], refs: one.plan.days[3].refs });
    // Restaurar la versión 2
    const rest = await applyOp(A, planId, { op: "restore", version: 2, baseVersion: one.plan.version }, TODAY);
    const v2 = (await getPlan(A, planId, 2))!;
    expect(rest.plan.days.map((x) => x.meals.map((m) => m.recipeId))).toEqual(v2.days.map((x) => x.meals.map((m) => m.recipeId)));
    expect(rest.plan.versions.length).toBeGreaterThanOrEqual(8);
    // Las versiones anteriores se pueden ver.
    expect((await getPlan(A, planId, 1))!.shownVersion).toBe(1);
  });

  it("una alergia declarada después impide restaurar una versión que ya no es compatible", async () => {
    const { applyOp, getPlan } = await import("./plans");
    const { savePreferences } = await import("./preferences");
    const v1 = (await getPlan(A, planId, 1))!;
    const used = new Set(v1.days.flatMap((d) => d.meals.flatMap((m) => m.items.map((i) => i.foodId))));
    const allergen = used.has("huevo") || used.has("huevo_duro") ? "huevo" : used.has("leche") || used.has("yogur") ? "lacteos" : "gluten";
    await savePreferences(A, [{ kind: "alergia", itemType: "alergeno", itemId: allergen, label: allergen }], 0);
    const cur = (await getPlan(A, planId))!;
    const e = await applyOp(A, planId, { op: "restore", version: 1, baseVersion: cur.version }, TODAY).catch((x) => x);
    expect(e.status).toBe(422);
    expect(e.extra.problems.length).toBeGreaterThan(0);
    await savePreferences(A, [], 1);
  });

  it("lista de compras: se consolida, se marca, se edita, se agregan ítems y no se borran en silencio", async () => {
    const { getShopping, updateShoppingItem, addShoppingItem, applyOp, getPlan, deleteShoppingItem } = await import("./plans");
    const s = await getShopping(A, planId);
    expect(s.items.length).toBeGreaterThan(10);
    expect(new Set(s.items.map((i) => i.foodId)).size).toBe(s.items.length);
    const first = s.items[0];
    const marked = await updateShoppingItem(A, first.id, { version: first.version, checked: true, qtyText: "1 bolsa" });
    expect(marked).toMatchObject({ checked: true, qtyText: "1 bolsa" });
    await expect(updateShoppingItem(A, first.id, { version: first.version, checked: false })).rejects.toMatchObject({ status: 409 });
    const manual = await addShoppingItem(A, planId, { name: "Papel absorbente", qtyText: "1" });
    expect(manual.manual).toBe(true);
    // Cambiar la minuta recalcula, conserva lo marcado y lo manual.
    const p = (await getPlan(A, planId))!;
    await applyOp(A, planId, { op: "regenerate", baseVersion: p.version }, TODAY);
    const after = await getShopping(A, planId);
    expect(after.items.find((i) => i.id === manual.id)).toBeTruthy();
    const kept = after.items.find((i) => i.id === first.id)!;
    expect(kept.checked).toBe(true);
    expect(kept.qtyText).toBe("1 bolsa");
    expect(await deleteShoppingItem(A, manual.id)).toBe(true);
    // B no ve la lista de A.
    expect((await getShopping(B, planId)).items).toEqual([]);
  });

  it("«Me la comí tal cual» desde la minuta registra los ingredientes de esa versión, sin duplicar", async () => {
    const { getPlan } = await import("./plans");
    const { createMeal } = await import("./meals");
    const p = (await getPlan(A, planId))!;
    const d = p.days[0];
    const meal = d.meals[0];
    const input = { date: d.date, time: meal.time, slot: "desayuno", origin: "plan", plannedMealId: d.refs[0], items: undefined, title: null, idempotencyKey: "plan-log-000001" };
    const r = await createMeal(A, input as never, d.date);
    expect(r.meal.items.map((i) => i.ref)).toEqual(meal.items.map((i) => `catalog:${i.foodId}`));
    // Lo que está en ml (aceite) se guarda en gramos con su densidad; el resto, igual a la minuta.
    r.meal.items.forEach((it, k) => (it.unit === "ml" ? expect(Math.abs(it.grams / meal.items[k].grams - 1)).toBeLessThan(0.15) : expect(it.grams).toBe(meal.items[k].grams)));
    expect(Math.abs(r.meal.totals.kcal - meal.totals.kcal)).toBeLessThanOrEqual(meal.items.length);
    const dup = await createMeal(A, input as never, d.date);
    expect(dup.duplicate).toBe(true);
    // B no puede registrar una comida de la minuta de A (no la ve).
    await expect(createMeal(B, { ...input, idempotencyKey: "plan-log-000002" } as never, d.date)).rejects.toMatchObject({ status: 404 });
  });

  it("aislamiento: B no ve ni cambia la minuta de A", async () => {
    const { getPlan, applyOp, listPlans, planDays } = await import("./plans");
    expect(await getPlan(B, planId)).toBeNull();
    expect(await listPlans(B)).toEqual([]);
    expect(await planDays(B, monday, addDays(monday, 6))).toEqual([]);
    await expect(applyOp(B, planId, { op: "regenerate", baseVersion: 1 }, TODAY)).rejects.toMatchObject({ status: 404 });
  });

  it("PDFs A, B, C, blanco y negro y sin calorías: se generan, se renderizan y pesan poco", async () => {
    const { pdfData } = await import("./plans");
    const { renderPlanPdf } = await import("./plan-pdf");
    const t0d = Date.now();
    const data = (await pdfData(A, planId, undefined, true, TODAY))!;
    log(`[medición] datos para PDF (minuta, alternativas, lista): ${Date.now() - t0d} ms`);
    const base = { name: data.name, kcal: true, macros: true, times: true, equivalences: true, shopping: false, qr: true, appUrl: "https://eat4fun.cl", generatedAt: "13-12-2026 09:00", bw: false };
    const cases = [
      ["A-detallada", { ...base, format: "a" as const }],
      ["A-detallada-sin-kcal-bn", { ...base, format: "a" as const, kcal: false, macros: false, bw: true, name: null }],
      ["B-refrigerador", { ...base, format: "b" as const }],
      ["B-refrigerador-bn", { ...base, format: "b" as const, bw: true, kcal: false }],
      ["C-supermercado", { ...base, format: "c" as const }],
      ["C-supermercado-bn", { ...base, format: "c" as const, bw: true }],
    ] as const;
    for (const [name, o] of cases) {
      const t0 = Date.now();
      const pdf = await renderPlanPdf(data.plan, o, data.pdf);
      const ms = Date.now() - t0;
      writeFileSync(`${OUT}/${name}.pdf`, pdf);
      log(`[medición] PDF ${name}: ${ms} ms, ${Math.round(pdf.length / 1024)} KB`);
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
      expect(pdf.length).toBeLessThan(600 * 1024);
      const text = execFileSync("pdftotext", ["-layout", `${OUT}/${name}.pdf`, "-"]).toString();
      expect(text).toContain("Página 1 de");
      if (name.startsWith("A")) expect(text).toMatch(/Miércoles|Sábado/); // tildes correctas
      if (name.includes("sin-kcal")) {
        expect(text).not.toMatch(/\bkcal\b/);
        expect(text).not.toContain("Camila");
      }
      if (name === "A-detallada") expect(text).toContain("Camila Prueba");
      if (name.startsWith("B")) expect(Number(execFileSync("pdfinfo", [`${OUT}/${name}.pdf`]).toString().match(/Pages:\s+(\d+)/)![1])).toBeLessThanOrEqual(2);
      if (name.startsWith("C")) expect(text).toMatch(/Frutas y verduras/);
    }
  }, 60_000);

  it("peso real de una unidad: se usa al registrar y es solo de esa persona", async () => {
    const { setFoodUnit } = await import("./plans");
    const { foodCards } = await import("./foods");
    await setFoodUnit(A, { foodId: "marraqueta", name: "marraqueta", grams: 90 });
    const [a] = await foodCards(A, ["catalog:marraqueta"]);
    const [b] = await foodCards(B, ["catalog:marraqueta"]);
    expect((a as { portionGrams?: number }).portionGrams).toBe(90);
    expect((b as { portionGrams?: number }).portionGrams).toBe(100);
  });

  it("exportar incluye minutas, versiones, compras y unidades; eliminar la cuenta borra todo", async () => {
    const { exportAccount, deleteAccount } = await import("./account");
    const x = (await exportAccount(A)) as Record<string, unknown>;
    expect(x.formato).toBe("eat4fun-exportacion-v6");
    expect((x.minutas as unknown[]).length).toBeGreaterThanOrEqual(3);
    expect((x.lista_de_compras as unknown[]).length).toBeGreaterThan(0);
    expect((x.unidades_propias as unknown[]).length).toBe(1);
    const { db } = await import("./db");
    await deleteAccount(A);
    for (const t of ["meal_plan", "meal_plan_version", "shopping_item", "food_unit"]) {
      const n = await db().query<{ n: number }>(`select count(*)::int as n from app.${t} where user_id = $1`, [A]);
      expect(n.rows[0].n).toBe(0);
    }
  });
});
