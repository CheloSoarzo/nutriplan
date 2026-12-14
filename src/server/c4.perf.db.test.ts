// Mediciones de rendimiento de la fase C4 contra PostgreSQL real (base local de pruebas): minuta del grupo para 2 y
// 4 adultos, compras consolidadas, PDF familiar, despensa compartida y cambios simultáneos. Sin IA.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { localDate } from "@/core/dates";

const url = process.env.TEST_DATABASE_URL;
const suite = url && /@(127\.0\.0\.1|localhost)(:\d+)?\//.test(url) ? describe : describe.skip;
const TODAY = localDate();
const ADULT = { name: "P", birthDate: "1988-03-10", sex: "femenino", heightCm: 165, weightKg: 62, goal: "Comer mejor", sports: [], restrictions: [], allergies: "", dislikes: "", mealsPerDay: "4", health: [], competition: null, updatedAt: "2026-12-01T10:00:00.000Z" };
const stamp = Date.now();
const [A, B, C, D] = ["a", "b", "c", "d"].map((k) => `c4p_${k}_${stamp}`);

suite("rendimiento C4", () => {
  const t: Record<string, number> = {};
  const timed = async <T,>(k: string, fn: () => Promise<T>) => {
    const t0 = performance.now();
    const r = await fn();
    t[k] = Math.round(performance.now() - t0);
    return r;
  };
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    for (const id of [A, B, C, D]) await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [id]);
    const { patchState } = await import("./user-state");
    await patchState(A, { body: { ...ADULT, name: "Ana", weightKg: 58 } });
    await patchState(B, { body: { ...ADULT, name: "Beto", sex: "masculino", heightCm: 182, weightKg: 88, allergies: "gluten" } });
    await patchState(C, { body: { ...ADULT, name: "Caro", restrictions: ["Vegetariano"] } });
    await patchState(D, { body: { ...ADULT, name: "Dani", sex: "masculino", weightKg: 75, allergies: "mani" } });
    const h = await import("./households");
    await h.resetInviteAttempts();
    const r = await h.createHousehold(A, { name: "Perf", displayName: "Ana", consent: true }, TODAY);
    await db().query("update app.household set tier = 'familia', capacity = 4 where id = $1", [r.household!.id]);
    for (const [u, n] of [[B, "Beto"], [C, "Caro"], [D, "Dani"]]) {
      const inv = (await h.createInvite(A, { channel: "enlace" }, "http://x")) as { url: string };
      await h.acceptInvite(u, { token: inv.url.split("#t=")[1], displayName: n, consent: true }, TODAY);
    }
  }, 60_000);
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [[A, B, C, D]]);
    console.log(`[rendimiento C4] ${JSON.stringify(t)}`);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("minuta del grupo: semana con 2 y con 4 adultos; mes con 4", { timeout: 120_000 }, async () => {
    const p = await import("./household-plans");
    const two = await timed("semana_2_adultos", () => p.generateHouseholdPlan(A, { period: "semana", start: TODAY, sharing: { default: { almuerzo: [A, B], cena: [A, B] } } }));
    expect(two.plan.days).toHaveLength(7);
    const four = await timed("semana_4_adultos", () => p.generateHouseholdPlan(A, { period: "semana", start: TODAY, sharing: { default: { desayuno: [A, B, C, D], almuerzo: [A, B, C, D], cena: [A, B, C, D] } } }));
    expect(four.plan.days.flatMap((d) => d.meals).length).toBeGreaterThan(0);
    const month = await timed("mes_4_adultos", () => p.generateHouseholdPlan(A, { period: "mes", start: TODAY, sharing: { default: { almuerzo: [A, B, C, D], cena: [A, B, C, D] } } }));
    expect(month.plan.days.length).toBeGreaterThanOrEqual(28);
    const shop = await timed("compras_consolidadas_semana_4", () => p.getHouseholdShopping(A, four.plan.id));
    expect(shop.items.length).toBeGreaterThan(5);
    await timed("compras_consolidadas_mes_4", () => p.getHouseholdShopping(A, month.plan.id));
    // PDF familiar detallado (A) del mes.
    const { renderPlanPdf } = await import("./plan-pdf");
    const { loadBook } = await import("./plans");
    const data = await p.householdPdfData(A, month.plan.id);
    const pdf = await timed("pdf_familiar_mes", () =>
      renderPlanPdf(data.plan, { format: "a", bw: false, name: null, kcal: false, macros: false, times: true, equivalences: false, shopping: true, qr: false, appUrl: "http://localhost", generatedAt: "hoy", family: { group: data.group, qrPath: "/juntos" } }, { book: loadBook(), foods: data.foods, shopping: data.shopping, alternatives: () => [] }),
    );
    expect(pdf.length).toBeGreaterThan(5000);
    // Cambios simultáneos: 4 personas cambian su porción a la vez sobre la misma versión → una gana, el resto 409.
    const cur = await p.getHouseholdPlan(A, four.plan.id);
    const key = cur.days.flatMap((d) => d.meals).find((m) => m.mode !== "afuera")!.key;
    const res = await timed("cambios_simultaneos_4", () =>
      Promise.allSettled([A, B, C, D].map((u) => p.applyHouseholdOp(u, four.plan.id, { op: "portion", key, factor: 1.1, baseVersion: cur.version, opKey: `perf-${u.split("_")[1]}-${stamp}` }))),
    );
    expect(res.filter((r) => r.status === "fulfilled").length).toBe(1);
  });
  it("despensa compartida: alta y 20 movimientos simultáneos sin negativos", { timeout: 60_000 }, async () => {
    const p = await import("./household-plans");
    const item = await p.addHouseholdPantryItem(A, { name: "Arroz", foodId: "arroz_blanco_cocido", quantity: 1000, unit: "g", idempotencyKey: `perf-pan-${stamp}` });
    const moves = await timed("despensa_20_movimientos", () =>
      Promise.allSettled(Array.from({ length: 20 }, (_, i) => p.moveHouseholdPantry([A, B, C, D][i % 4], item.id, { reason: "consumo", amount: 100, idempotencyKey: `perf-mv-${i}-${stamp}` }))),
    );
    const ok = moves.filter((r) => r.status === "fulfilled").length;
    const pan = await p.getHouseholdPantry(A);
    const row = pan.items.find((x) => x.id === item.id);
    expect(ok).toBeGreaterThan(0);
    expect(row?.quantity ?? 0).toBeGreaterThanOrEqual(0);
    expect(row?.quantity ?? 0).toBe(Math.max(0, 1000 - ok * 100));
  });
});
