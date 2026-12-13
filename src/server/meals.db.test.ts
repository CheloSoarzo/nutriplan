// Diario de comidas contra PostgreSQL real (fase B). Se ejecuta con TEST_DATABASE_URL (dueño sin superusuario).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, localDate } from "@/core/dates";
import type { BodyProfile } from "@/core/targets";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

const TODAY = localDate();
const YESTERDAY = addDays(TODAY, -1);
const BODY: BodyProfile = {
  name: "Prueba",
  birthDate: "1990-01-01",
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
  updatedAt: "2026-12-01T00:00:00.000Z",
};
/** Tabla de objetivos con 2.200 kcal en descanso (para el caso obligatorio). */
const BASE_2200 = Object.fromEntries(
  ["descanso", "recuperacion", "fuerza", "aerobico", "intenso", "doble", "prolongado", "competencia"].map((t) => [t, { kcal: 2200, protein: 120, carbs: 270, fat: 70 }]),
);

suite("diario de comidas (PostgreSQL)", () => {
  const A = `meal_a_${Date.now()}`;
  const B = `meal_b_${Date.now()}`;
  let food100 = ""; // alimento propio de A: 100 kcal por 100 g

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db, asUser } = await import("./db");
    for (const id of [A, B]) {
      await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [id]);
      const { patchState } = await import("./user-state");
      await patchState(id, { body: BODY, trainings: [] });
    }
    // Objetivo de hoy fijado en 2.200 kcal con la misma versión del perfil (lo usa tal cual).
    await asUser(A, (c) =>
      c.query("insert into app.daily_target (user_id, day, base, profile_updated_at) values ($1, $2, $3, $4)", [A, TODAY, JSON.stringify(BASE_2200), BODY.updatedAt]),
    );
    const { createCustomFood } = await import("./foods");
    const f = await createCustomFood(A, { name: "Prueba 100", protein: 0, carbs: 25, fat: 0, source: "persona" });
    if (!("food" in f)) throw new Error("no se creó el alimento");
    food100 = f.food.ref;
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [[A, B]]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  const meal = (slot: string, grams: number, extra: Record<string, unknown> = {}) => ({
    date: TODAY,
    time: null,
    slot,
    origin: "manual",
    plannedMealId: null,
    title: null,
    idempotencyKey: null,
    items: [{ ref: food100, quantity: grams, unit: "g" }],
    ...extra,
  });

  it("caso obligatorio 2.200: crear, borrar, editar cantidades y cambiar de fecha recalcula el balance", async () => {
    const { createMeal, daySummary, deleteMeal, updateMeal } = await import("./meals");
    const bal = async (d = TODAY) => {
      const s = await daySummary(A, d, TODAY);
      return [s.balance.consumed.kcal, s.balance.remaining?.kcal];
    };
    expect(await bal()).toEqual([0, 2200]);
    const b = (await createMeal(A, meal("desayuno", 450) as never, TODAY)).meal;
    expect(await bal()).toEqual([450, 1750]);
    const l = (await createMeal(A, meal("almuerzo", 750) as never, TODAY)).meal;
    expect(await bal()).toEqual([1200, 1000]);
    const d = (await createMeal(A, meal("cena", 800) as never, TODAY)).meal;
    expect(await bal()).toEqual([2000, 200]);
    await deleteMeal(A, l.id, l.version);
    expect(await bal()).toEqual([1250, 950]);
    const d2 = await updateMeal(A, d.id, d.version, { items: [{ ref: food100, quantity: 900, unit: "g" }] });
    expect(d2.version).toBe(2);
    expect(await bal()).toEqual([1350, 850]);
    // Cambiar la fecha actualiza ambos días.
    await updateMeal(A, b.id, b.version, { date: YESTERDAY });
    expect(await bal()).toEqual([900, 1300]);
    expect((await bal(YESTERDAY))[0]).toBe(450);
    // Pasarse se muestra tal cual.
    await createMeal(A, meal("colacion", 1500) as never, TODAY);
    const s = await daySummary(A, TODAY, TODAY);
    expect(s.balance).toMatchObject({ exceeded: true, remaining: { kcal: -200 } });
  });

  it("idempotencia: doble toque y envíos simultáneos con la misma clave guardan una sola comida", async () => {
    const { createMeal, listMeals } = await import("./meals");
    const key = `test:${Date.now()}`;
    const first = await createMeal(A, meal("once", 100, { idempotencyKey: key }) as never, TODAY);
    const again = await createMeal(A, meal("once", 100, { idempotencyKey: key }) as never, TODAY);
    expect(again).toMatchObject({ duplicate: true, meal: { id: first.meal.id } });
    const key2 = `test2:${Date.now()}`;
    const many = await Promise.all(Array.from({ length: 6 }, () => createMeal(A, meal("once", 120, { idempotencyKey: key2 }) as never, TODAY)));
    expect(new Set(many.map((m) => m.meal.id)).size).toBe(1);
    const all = await listMeals(A, TODAY, TODAY);
    expect(all.filter((m) => m.totals.kcal === 120)).toHaveLength(1);
  });

  it("concurrencia: editar desde una versión vieja no pisa; devuelve la guardada", async () => {
    const { createMeal, updateMeal, MealError } = await import("./meals");
    const m = (await createMeal(A, meal("once", 200) as never, TODAY)).meal;
    await updateMeal(A, m.id, m.version, { items: [{ ref: food100, quantity: 300, unit: "g" }] }); // «otro dispositivo»
    const stale = updateMeal(A, m.id, m.version, { items: [{ ref: food100, quantity: 50, unit: "g" }] });
    await expect(stale).rejects.toBeInstanceOf(MealError);
    await expect(stale).rejects.toMatchObject({ status: 409, current: { totals: { kcal: 300 }, version: 2 } });
  });

  it("aislamiento: otra persona no ve, no edita, no borra ni usa los alimentos propios ajenos", async () => {
    const { createMeal, getMeal, listMeals, updateMeal, deleteMeal } = await import("./meals");
    const m = (await createMeal(A, meal("cena", 100) as never, TODAY)).meal;
    expect(await getMeal(B, m.id)).toBeNull();
    expect(await listMeals(B, TODAY, TODAY)).toEqual([]);
    await expect(updateMeal(B, m.id, 1, { slot: "once" })).rejects.toMatchObject({ status: 404 });
    await expect(deleteMeal(B, m.id, null)).rejects.toMatchObject({ status: 404 });
    await expect(createMeal(B, meal("cena", 100) as never, TODAY)).rejects.toMatchObject({ status: 422 });
    const { asUser } = await import("./db");
    await expect(
      asUser(B, (c) =>
        c.query(
          `insert into app.meal_log_item (meal_id, user_id, position, food_ref, name, grams, unit, per100, kcal, protein, carbs, fat, source)
           values ($1, $2, 9, 'catalog:arroz', 'x', 1, 'g', '{}', 1, 0, 0, 0, 'x')`,
          [m.id, B],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    expect((await getMeal(A, m.id))?.items).toHaveLength(1);
  });

  it("alimento desconocido: no se guarda ni se le asigna cero", async () => {
    const { createMeal } = await import("./meals");
    await expect(createMeal(A, meal("cena", 100, { items: [{ ref: "catalog:no_existe", quantity: 100, unit: "g" }] }) as never, TODAY)).rejects.toMatchObject({ status: 422 });
    await expect(createMeal(A, meal("cena", 100, { items: [{ ref: "custom:00000000-0000-0000-0000-000000000000", quantity: 1, unit: "g" }] }) as never, TODAY)).rejects.toMatchObject({ status: 422 });
  });

  it("el historial guarda la foto de los valores: si el alimento cambia o se borra, la comida no cambia", async () => {
    const { createMeal, getMeal } = await import("./meals");
    const { createCustomFood, deleteCustomFood } = await import("./foods");
    const f = await createCustomFood(A, { name: `Temporal ${Date.now()}`, protein: 10, carbs: 10, fat: 10, source: "etiqueta" });
    if (!("food" in f)) throw new Error("x");
    const m = (await createMeal(A, meal("once", 100, { items: [{ ref: f.food.ref, quantity: 100, unit: "g" }] }) as never, TODAY)).meal;
    await deleteCustomFood(A, f.food.ref.slice(7));
    const again = await getMeal(A, m.id);
    expect(again?.totals.kcal).toBe(170);
    expect(again?.items[0].per100).toMatchObject({ protein: 10, carbs: 10, fat: 10 });
  });

  it("«Me la comí tal cual»: el servidor arma los ingredientes desde el plan", async () => {
    const { createMeal } = await import("./meals");
    const { buildDay } = await import("@/mocks/plan");
    const { computeTargets } = await import("@/core/targets");
    const planned = buildDay(TODAY, [], {}, computeTargets(BODY, TODAY)).meals[0];
    const r = await createMeal(B, { date: TODAY, time: null, slot: "desayuno", origin: "plan", plannedMealId: planned.id, title: null, idempotencyKey: `plan:${planned.id}`, items: undefined as never }, TODAY);
    expect(r.meal.items.map((i) => i.ref)).toEqual(planned.items.map((i) => `catalog:${i.foodId}`));
    expect(r.meal.origin).toBe("plan");
    expect(r.meal.title).toBe(planned.title);
    const twice = await createMeal(B, { date: TODAY, time: null, slot: "desayuno", origin: "plan", plannedMealId: planned.id, title: null, idempotencyKey: `plan:${planned.id}`, items: undefined as never }, TODAY);
    expect(twice.duplicate).toBe(true);
  });

  it("objetivos históricos: cambiar el perfil cambia hoy, no los días pasados", async () => {
    const { daySummary } = await import("./meals");
    const { patchState } = await import("./user-state");
    const before = await daySummary(B, YESTERDAY, TODAY); // fija ayer
    const todayBefore = await daySummary(B, TODAY, TODAY);
    await patchState(B, { body: { ...BODY, weightKg: 90, updatedAt: "2026-12-12T00:00:00.000Z" } });
    const after = await daySummary(B, YESTERDAY, TODAY);
    const todayAfter = await daySummary(B, TODAY, TODAY);
    expect(after.balance.target).toEqual(before.balance.target);
    expect(todayAfter.balance.target!.kcal).toBeGreaterThan(todayBefore.balance.target!.kcal);
    // Un entrenamiento agregado después a un día pasado usa la tabla de ese día (sin doble conteo de energía).
    await patchState(B, { trainings: [{ id: "t1", date: YESTERDAY, sport: "Pesas", time: "18:00", durationMin: 60, rpe: 7, done: true }] });
    const trained = await daySummary(B, YESTERDAY, TODAY);
    expect(trained.dayType).toBe("fuerza");
    expect(trained.balance.target!.kcal).toBeGreaterThan(before.balance.target!.kcal);
  });

  it("plan bloqueado por salud: sin objetivo; el diario sigue funcionando", async () => {
    const { daySummary, createMeal } = await import("./meals");
    const { patchState } = await import("./user-state");
    const C = `meal_c_${Date.now()}`;
    const { db } = await import("./db");
    await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [C]);
    try {
      await patchState(C, { body: { ...BODY, health: ["Enfermedad renal"] } });
      await createMeal(C, { ...meal("almuerzo", 1), items: [{ ref: "catalog:arroz", quantity: 150, unit: "g" }] } as never, TODAY);
      const s = await daySummary(C, TODAY, TODAY);
      expect(s).toMatchObject({ planBlocked: true, balance: { target: null, remaining: null } });
      expect(s.balance.consumed.kcal).toBeGreaterThan(0);
    } finally {
      await db().query(`delete from "user" where id = $1`, [C]);
    }
  });

  it("agua: agregar, idempotencia, editar con versión, borrar y aislamiento", async () => {
    const { addWater, updateWater, deleteWater, listWater, WaterError } = await import("./water");
    const { asUser } = await import("./db");
    const key = `w:${Date.now()}`;
    const w = await addWater(A, { date: TODAY, time: null, ml: 250, label: "Vaso", idempotencyKey: key });
    expect((await addWater(A, { date: TODAY, time: null, ml: 250, label: "Vaso", idempotencyKey: key })).duplicate).toBe(true);
    const w2 = await updateWater(A, w.entry.id, 1, { ml: 300 });
    expect(w2).toMatchObject({ ml: 300, version: 2 });
    await expect(updateWater(A, w.entry.id, 1, { ml: 10 })).rejects.toBeInstanceOf(WaterError);
    expect(await asUser(B, (c) => listWater(c, TODAY))).toEqual([]);
    expect(await deleteWater(B, w.entry.id)).toBe(false);
    expect(await deleteWater(A, w.entry.id)).toBe(true);
  });

  it("exportar incluye diario, alimentos propios, objetivos y agua; eliminar la cuenta lo borra todo", async () => {
    const { exportAccount, deleteAccount } = await import("./account");
    const { addWater } = await import("./water");
    await addWater(A, { date: TODAY, time: null, ml: 500, label: null, idempotencyKey: null });
    const e = await exportAccount(A);
    expect(e.formato).toBe("eat4fun-exportacion-v3");
    expect(e.diario_de_comidas.length).toBeGreaterThan(0);
    expect(e.diario_de_comidas[0].alimentos.length).toBeGreaterThan(0);
    expect(e.alimentos_propios.length).toBeGreaterThan(0);
    expect(e.objetivos_por_dia.length).toBeGreaterThan(0);
    expect(e.agua.length).toBe(1);
    const D = `meal_d_${Date.now()}`;
    const { db } = await import("./db");
    await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [D]);
    const { createMeal } = await import("./meals");
    await createMeal(D, { ...meal("almuerzo", 1), items: [{ ref: "catalog:arroz", quantity: 150, unit: "g" }] } as never, TODAY);
    const { asUser: as } = await import("./db");
    expect((await as(D, (c) => c.query("select count(*)::int as n from app.meal_log_item"))).rows[0].n).toBe(1);
    await addWater(D, { date: TODAY, time: null, ml: 200, label: null, idempotencyKey: null });
    expect(await deleteAccount(D)).toBe(true);
    const { asUser } = await import("./db");
    for (const t of ["meal_log", "meal_log_item", "water_log", "daily_target", "custom_food"]) {
      // Con la identidad de la cuenta borrada (RLS deja ver sus filas si existieran): no queda nada.
      const r = await asUser(D, (c) => c.query(`select count(*)::int as n from app.${t}`));
      expect(r.rows[0].n).toBe(0);
    }
  });
});

suite("estado entre dispositivos (PostgreSQL)", () => {
  const U = `state_${Date.now()}`;
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [U]);
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = $1`, [U]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("dos sesiones: la que guarda desde una versión vieja recibe conflicto y no pisa", async () => {
    const { patchState, getStateWithVersions } = await import("./user-state");
    const first = await patchState(U, { trainings: [{ id: "a" }] }, { trainings: 0 });
    expect(first).toMatchObject({ ok: true, versions: { trainings: 1 } });
    // Teléfono y computador parten de la versión 1.
    const phone = await patchState(U, { trainings: [{ id: "a" }, { id: "phone" }] }, { trainings: 1 });
    expect(phone.ok).toBe(true);
    const laptop = await patchState(U, { trainings: [{ id: "a" }, { id: "laptop" }] }, { trainings: 1 });
    expect(laptop).toMatchObject({ ok: false, conflicts: ["trainings"], state: { trainings: [{ id: "a" }, { id: "phone" }] } });
    expect((await getStateWithVersions(U)).state.trainings).toEqual([{ id: "a" }, { id: "phone" }]);
    // Claves distintas no chocan (perfil desde un equipo, entrenamientos desde otro).
    expect((await patchState(U, { profile: { style: "amigable" } }, { profile: 0 })).ok).toBe(true);
    // Envíos simultáneos desde la misma versión: solo uno gana.
    const v = (await getStateWithVersions(U)).versions.trainings!;
    const race = await Promise.all([1, 2, 3, 4].map((i) => patchState(U, { trainings: [{ id: `r${i}` }] }, { trainings: v })));
    expect(race.filter((r) => r.ok)).toHaveLength(1);
  });
});

suite("presupuesto de IA con reservas (PostgreSQL)", () => {
  beforeAll(() => {
    process.env.DATABASE_URL = url;
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query("delete from app.ai_reservation where user_hash like 'test%' or usd = 0.004");
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("solicitudes simultáneas no pasan juntas el tope del mes; un reinicio no lo borra", async () => {
    const { reserveBudget, releaseBudget, resetBudget } = await import("./budget");
    resetBudget();
    const { db } = await import("./db");
    await db().query("delete from app.ai_reservation");
    const { budgetStatus } = await import("./budget");
    const spent = (await budgetStatus()).gastado_usd;
    // Tope del proyecto = lo ya gastado + 0,012 (margen 0,001): con reservas de 0,004 caben 2, no 10.
    const env = { ...process.env, AI_BUDGET_USD_MONTH: String(spent + 0.012), AI_BUDGET_BLOCK_USD: String(spent + 0.012), AI_BUDGET_MARGIN_USD: "0.001", AI_RESERVATION_USD: "0.004", AI_USER_BUDGET_USD_MONTH: "5" };
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => reserveBudget(`u${i}`, Date.now(), env)));
    const ok = results.filter((r) => r.ok);
    expect(ok.length).toBe(2);
    expect(results.find((r) => !r.ok)).toMatchObject({ scope: "proyecto" });
    // «Reinicio»: se borra la memoria del proceso; las reservas siguen en la base y siguen contando.
    resetBudget();
    expect((await reserveBudget("otra", Date.now(), env)).ok).toBe(false);
    for (const r of ok) if (r.ok) await releaseBudget(r.id);
    expect((await reserveBudget("otra", Date.now(), env)).ok).toBe(true);
    await db().query("delete from app.ai_reservation");
  });
});

suite("asistente con el contexto del servidor (PostgreSQL, sin IA externa)", () => {
  const E = `snap_${Date.now()}`;
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db, asUser } = await import("./db");
    await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [E]);
    const { patchState } = await import("./user-state");
    await patchState(E, { body: BODY, trainings: [] });
    await asUser(E, (c) =>
      c.query("insert into app.daily_target (user_id, day, base, profile_updated_at) values ($1, $2, $3, $4)", [E, TODAY, JSON.stringify(BASE_2200), BODY.updatedAt]),
    );
    const { createCustomFood } = await import("./foods");
    const f = await createCustomFood(E, { name: "Prueba 100", protein: 0, carbs: 25, fat: 0, source: "persona" });
    if (!("food" in f)) throw new Error("x");
    const { createMeal } = await import("./meals");
    const base = { time: null, origin: "manual", plannedMealId: null, title: null, idempotencyKey: null };
    await createMeal(E, { ...base, date: TODAY, slot: "desayuno", items: [{ ref: f.food.ref, quantity: 450, unit: "g" }] } as never, TODAY);
    await createMeal(E, { ...base, date: YESTERDAY, slot: "almuerzo", items: [{ ref: "catalog:lentejas", quantity: 300, unit: "g" }] } as never, TODAY);
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = $1`, [E]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("el contexto sale de la base: el teléfono no puede cambiar el balance", async () => {
    const { buildSnapshot } = await import("./snapshot");
    const { snapshot } = await buildSnapshot(E);
    expect(snapshot.today).toBe(TODAY);
    expect(snapshot.diary?.[TODAY]).toMatchObject({ consumed: { kcal: 450 }, target: { kcal: 2200 } });
    expect(snapshot.diary?.[YESTERDAY]?.meals[0].foods).toEqual(["Lentejas guisadas"]);
  });

  it("responde con el diario real: calorías que quedan, proteínas, qué comí hoy y ayer, once y objetivo", async () => {
    const { buildSnapshot } = await import("./snapshot");
    const { respond } = await import("@/ai/orchestrator");
    const { mockProvider } = await import("@/ai/mock-provider");
    const { snapshot, profile } = await buildSnapshot(E);
    const ask = async (q: string) =>
      (await respond({ messages: [{ role: "user", content: q }], snapshot, profile, consentExternal: false }, { provider: mockProvider })).reply;
    const left = await ask("¿Cuántas calorías me quedan?");
    expect(left.tools).toContain("resumen_del_dia");
    expect(left.text).toMatch(/1\.750/);
    expect((await ask("¿Cuántas proteínas llevo?")).tools).toContain("resumen_del_dia");
    const hoy = await ask("¿Qué comí hoy?");
    expect(hoy.text).toMatch(/450/);
    const ayer = await ask("¿Qué comí ayer?");
    expect(ayer.text).toMatch(/lentejas/i);
    expect((await ask("¿Qué puedo comer de once?")).tools).toContain("resumen_del_dia");
    expect((await ask("¿Cuánto me falta para mi objetivo?")).text).toMatch(/1\.750/);
  });

  it("registrar desde el asistente: propone y espera confirmación (no guarda solo)", async () => {
    const { buildSnapshot } = await import("./snapshot");
    const { respond } = await import("@/ai/orchestrator");
    const { mockProvider } = await import("@/ai/mock-provider");
    const { listMeals } = await import("./meals");
    const before = (await listMeals(E, TODAY, TODAY)).length;
    const { snapshot, profile } = await buildSnapshot(E);
    const r = await respond(
      { messages: [{ role: "user", content: "Me comí dos huevos con una marraqueta y un café con leche" }], snapshot, profile, consentExternal: false },
      { provider: mockProvider },
    );
    const a = r.reply.actions.find((x) => x.kind === "logMeal");
    expect(a).toBeTruthy();
    expect(a && a.kind === "logMeal" && a.items.map((i) => i.ref ?? `?${i.label}`)).toEqual(["catalog:huevo", "catalog:marraqueta", "?Cafe con leche"]);
    expect(r.reply.text).not.toMatch(/registr[eé]|guard[eé]|qued[oó] (registrad|guardad)/i);
    expect((await listMeals(E, TODAY, TODAY)).length).toBe(before);
  });
});
