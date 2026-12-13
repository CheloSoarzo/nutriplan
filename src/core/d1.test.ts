// Fase D1: regresiones de los hallazgos de C4 en documentos, compras y meal prep (grupos de 2 y 4 integrantes).
// Prueban las CAUSAS en los generadores (no solo los ejemplos): base de las cantidades, estados crudo/cocido,
// preparaciones compuestas, porciones del meal prep, instrucciones sin cantidades fijas y nombres chilenos ↔ USDA.
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { computeTargets, type BodyProfile } from "./targets";
import { rulesFor } from "./restrictions";
import { MEAL_PRESETS, itemOf, type Catalog, type PlanDayOut, type PlanFood, type RecipeBook } from "./planner";
import { planShared, type Member, type MemberProfile } from "./household";
import { consolidate } from "./plan-shopping";
import { planMealPrep } from "./meal-prep";
import { asPlanDays } from "@/server/household-plans";
import { amountsBasis, newDoc, renderPlanPdf, renderPrepPdf, type PdfOptions } from "@/server/plan-pdf";
import type { PlanView } from "@/server/plans";

const root = process.cwd();
const raw = JSON.parse(readFileSync(path.join(root, "db/catalog/catalogo.json"), "utf8")) as { version: string; foods: (PlanFood & { hidden?: boolean; planningOk: boolean; sourceName?: string | null })[] };
const book = JSON.parse(readFileSync(path.join(root, "db/catalog/recetas-minuta.json"), "utf8")) as RecipeBook;
const byId = new Map(raw.foods.map((f) => [f.id, { ...f, usable: !f.hidden && f.planningOk && f.per100.protein != null && f.per100.carbs != null && f.per100.fat != null } as PlanFood]));
const foods: Catalog = { get: (id) => byId.get(id) };

const BODY: BodyProfile = {
  name: "A", birthDate: "1990-05-01", sex: "femenino", heightCm: 160, weightKg: 58, goal: "Comer mejor", sports: [], restrictions: [], allergies: "", dislikes: "", mealsPerDay: "4", health: [], competition: null, updatedAt: "2026-12-01T00:00:00Z",
};
function profile(body: BodyProfile): MemberProfile {
  const rules = rulesFor(body, []);
  return { plannable: true, targets: computeTargets(body, "2026-12-13"), blocked: Object.keys(rules.blocked), warnings: Object.keys(rules.warnings), avoided: Object.keys(rules.avoided), liked: Object.keys(rules.liked), unrecognized: rules.unrecognized.length > 0, equipment: [], cookMinutes: null, slots: MEAL_PRESETS["4"], trainings: [] };
}
const ANA: Member = { id: "ana", name: "Ana", profile: profile(BODY) };
const BETO: Member = { id: "beto", name: "Beto", profile: profile({ ...BODY, name: "B", sex: "masculino", heightCm: 182, weightKg: 88 }) };
const CAMI: Member = { id: "cami", name: "Cami", profile: profile({ ...BODY, name: "C", heightCm: 168, weightKg: 64 }) };
const DANI: Member = { id: "dani", name: "Dani", profile: profile({ ...BODY, name: "D", sex: "masculino", heightCm: 175, weightKg: 70 }) };
const WEEK = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];

function group(members: Member[], seed = "d1") {
  const ids = members.map((m) => m.id);
  const r = planShared(
    { dates: WEEK, sharing: Object.fromEntries(WEEK.map((d) => [d, { almuerzo: ids, cena: ids }])), members, options: { variety: "media", seed } },
    book,
    foods,
  );
  return { r, days: asPlanDays(r.days, foods) };
}

const COOKED_IN_USE = (() => {
  const ids = new Set<string>();
  for (const r of book.recetas) for (const i of r.ingredientes) ids.add(i.id);
  for (const g of Object.values(book.intercambios)) for (const id of g.ids) ids.add(id);
  // Ingredientes de las preparaciones compuestas que se separan para comprar.
  for (const id of [...ids]) for (const i of byId.get(id)?.ingredients ?? []) ids.add(i.id);
  return [...ids].filter((id) => byId.get(id)?.state === "cocido");
})();

describe("D1 · lista de compras: un alimento, una línea", () => {
  it("todo alimento cocido que usa la minuta tiene su forma cruda o se declara que se compra listo", () => {
    const listo = new Set(book.compra?.cocido_listo ?? []);
    const missing = COOKED_IN_USE.filter((id) => !book.crudo_de[id] && !listo.has(id) && !book.compra?.desglose[id]);
    expect(missing).toEqual([]);
    for (const [cooked, rawId] of Object.entries(book.crudo_de)) {
      expect(byId.get(cooked), cooked).toBeTruthy();
      expect(byId.get(rawId)?.state, `${cooked} → ${rawId}`).toBe("crudo");
    }
  });
  it("papa al horno, papa cocida y puré se compran como una sola línea de papa cruda", () => {
    const day: PlanDayOut = {
      date: WEEK[0], weekday: "lunes", type: "descanso", target: { kcal: 0, protein: 0, carbs: 0, fat: 0 }, trainings: [], totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null }, status: "ok", notices: [],
      meals: [
        { idx: 0, slot: "almuerzo", label: "Almuerzo", time: "13:30", recipeId: null, title: "x", items: [{ foodId: "papa_horno", grams: 200 }, { foodId: "papa", grams: 150 }, { foodId: "pure_papas", grams: 200 }] as never, totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null }, instructions: [], minutes: null, activeMinutes: null, difficulty: null, equipment: [], cost: null, portable: false, locked: false },
      ],
    };
    const lines = consolidate([day], book, foods);
    const potato = lines.filter((l) => /papa/i.test(l.name));
    expect(potato.map((l) => l.foodId)).toEqual(["papa_cruda"]);
    expect(potato[0].estimated).toBe(true);
    // El puré casero suma leche y mantequilla (estimado), no solo papa.
    expect(lines.some((l) => l.foodId === "leche_entera" && l.estimated)).toBe(true);
    expect(lines.some((l) => l.foodId === "mantequilla" && l.estimated)).toBe(true);
  });
  it("las preparaciones caseras se separan en ingredientes; el pan y las empanadas se compran listos", () => {
    const meal = (items: [string, number][]) => ({ idx: 0, slot: "almuerzo" as const, label: "Almuerzo", time: "13:30", recipeId: null, title: "x", items: items.map(([foodId, grams]) => ({ foodId, grams })) as never, totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null }, instructions: [], minutes: null, activeMinutes: null, difficulty: null, equipment: [], cost: null, portable: false, locked: false });
    const day = { date: WEEK[0], weekday: "lunes", type: "descanso", target: { kcal: 0, protein: 0, carbs: 0, fat: 0 }, trainings: [], totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null }, status: "ok", notices: [], meals: [meal([["humitas", 360], ["ensalada", 150], ["marraqueta", 100], ["empanada_pino", 290], ["huevo_duro", 100]])] } as PlanDayOut;
    const ids = consolidate([day], book, foods).map((l) => l.foodId);
    for (const id of ["choclo", "cebolla", "albahaca", "tomate", "cilantro", "marraqueta", "empanada_pino", "huevo"]) expect(ids, id).toContain(id);
    for (const id of ["humitas", "ensalada", "harina_trigo", "levadura", "huevo_duro"]) expect(ids, id).not.toContain(id);
    const egg = consolidate([day], book, foods).find((l) => l.foodId === "huevo")!;
    expect(egg.estimated).toBe(false);
  });
});

describe("D1 · grupos de 2 y 4 integrantes", () => {
  for (const members of [[ANA, BETO], [ANA, BETO, CAMI, DANI]]) {
    const n = members.length;
    it(`${n} integrantes: la lista de compras suma las porciones de todos`, () => {
      const { r, days } = group(members);
      const sumPortions = new Map<string, number>();
      for (const m of members) for (const p of Object.values(r.portions[m.id] ?? {})) for (const i of p.items) sumPortions.set(i.foodId, (sumPortions.get(i.foodId) ?? 0) + i.grams);
      const sumTotals = new Map<string, number>();
      for (const d of days) for (const m of d.meals) for (const i of m.items) sumTotals.set(i.foodId, (sumTotals.get(i.foodId) ?? 0) + i.grams);
      for (const [id, g] of sumPortions) expect(Math.abs((sumTotals.get(id) ?? 0) - g), id).toBeLessThanOrEqual(n * 7 * 2);
      // Mismo alimento base = una línea (sin «papa al horno» y «papa cruda» a la vez).
      const lines = consolidate(days, book, foods);
      const names = lines.map((l) => l.foodId);
      expect(new Set(names).size).toBe(names.length);
      for (const [cooked, rawId] of Object.entries(book.crudo_de)) if (names.includes(rawId)) expect(names, `${cooked} y ${rawId}`).not.toContain(cooked);
    });
    it(`${n} integrantes: el meal prep cuenta una porción por persona en cada comida`, () => {
      const { r, days } = group(members);
      const prep = planMealPrep(days, book, foods, { cookDays: [WEEK[0], WEEK[3]], minutes: 360, maxPreps: 8, freeze: true, daily: false });
      expect(prep.sessions.length).toBeGreaterThan(0);
      for (const s of prep.sessions)
        for (const p of s.preparations) {
          const expected = p.uses.reduce((a, u) => {
            const meal = r.days.find((d) => d.date === u.date)!.meals.find((m) => m.label === u.label && m.recipeId === p.recipeId)!;
            return a + meal.servings;
          }, 0);
          expect(p.portions, p.title).toBe(expected);
          expect(p.uses.every((u) => u.servings >= 1)).toBe(true);
        }
      const all = prep.sessions.flatMap((s) => s.preparations);
      expect(all.some((p) => p.portions >= n)).toBe(true);
    });
  }
});

describe("D1 · documentos", () => {
  it("las cantidades del grupo se rotulan como totales, nunca «por persona»", () => {
    expect(amountsBasis({ family: { group: "Casa", qrPath: "/juntos/minuta/x" } })).toMatch(/totales para todo el grupo/);
    expect(amountsBasis({})).toMatch(/para una persona/);
    const src = readFileSync(path.join(root, "src/server/plan-pdf.ts"), "utf8");
    expect(src).not.toMatch(/"Cantidades por persona/);
  });
  it("las instrucciones no fijan cantidades que no escalan con la porción (p. ej. «dos huevos»)", () => {
    const FIXED = /\b(un|una|dos|tres|cuatro|cinco|media|medio|\d+)\s+(huevos?|rebanadas?|vasos?|porci[oó]n|porciones|marraquetas?|hallullas?|panes|mandarinas?|naranjas?|manzanas?|pl[aá]tanos?|tazas?|cucharadas?|cucharaditas?|filetes?|presas?|pechugas?|trutros?|papas)\b/i;
    const bad = book.recetas.flatMap((r) => r.instrucciones.filter((s) => FIXED.test(s)).map((s) => `${r.id}: ${s}`));
    expect(bad).toEqual([]);
  });
  it("un pescado USDA genérico no se presenta como corvina chilena; la lechuga costina es la romana", () => {
    const corvina = byId.get("corvina_cocida")!;
    expect(corvina.name).not.toMatch(/^Corvina/);
    expect(corvina.name).toMatch(/sea bass/);
    expect((raw.foods.find((f) => f.id === "lechuga_costina")?.sourceName ?? "").toLowerCase()).toMatch(/romaine|cos/);
    expect(book.recetas.some((r) => /corvina/i.test(r.nombre))).toBe(false);
  });

  const hasPdftotext = (() => {
    try {
      execFileSync("pdftotext", ["-v"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  })();
  const text = (buf: Buffer) => {
    const dir = mkdtempSync(path.join(tmpdir(), "e4f-pdf-"));
    const f = path.join(dir, "x.pdf");
    writeFileSync(f, buf);
    const pages = Number(/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [f]).toString())![1]);
    return Array.from({ length: pages }, (_, i) => execFileSync("pdftotext", ["-f", String(i + 1), "-l", String(i + 1), "-layout", f, "-"]).toString());
  };

  for (const members of [[ANA, BETO], [ANA, BETO, CAMI, DANI]])
    it.skipIf(!hasPdftotext)(`${members.length} integrantes: PDF del grupo sin «por persona» y sin páginas casi vacías`, async () => {
      const { days } = group(members);
      const plan = { id: randomUUID(), period: "semana", start: WEEK[0], end: WEEK[6], version: 1, status: "activa", createdAt: "", updatedAt: "", shownVersion: 1, days: days.map((d) => ({ ...d, refs: [] })), totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null, days: 7, okDays: 7 }, inputs: {}, catalogVersion: raw.version, recipesVersion: book.version, versions: [] } as unknown as PlanView;
      const base: PdfOptions = { format: "a", bw: false, name: null, kcal: false, macros: false, times: true, equivalences: false, shopping: false, qr: false, appUrl: "https://eat4fun.cl", generatedAt: "13-12-2026 10:00", family: { group: "Casa", qrPath: "/juntos/minuta/x" } };
      const ctx = { book, foods, alternatives: () => [], shopping: null };
      for (const format of ["a", "b", "c", "d"] as const) {
        const buf = await renderPlanPdf(plan, { ...base, format }, ctx);
        // Con D1_PDF_DIR se guardan los PDF de ejemplo del informe (grupo de 2 y de 4 integrantes ficticios).
        if (process.env.D1_PDF_DIR) writeFileSync(path.join(process.env.D1_PDF_DIR, `grupo-${members.length}-${format}.pdf`), buf);
        const pages = text(buf);
        const all = pages.join("\n");
        expect(all, format).not.toMatch(/por persona/i);
        // Fase E1: sin identificadores de prueba ni versiones vacías, sin «(preparado)» y con plurales correctos.
        expect(all, format).not.toMatch(/Catálogo x|sin versión registrada|Minuta 00000000|\(preparado\)|platos hondo\b|^[A-ZÁÉÍÓÚ][a-záéíóúñ]*a \(crudo\)/m);
        expect(all, format).toMatch(/totales para todo el grupo/);
        // Ninguna página (salvo una única) queda con solo el encabezado y una nota.
        if (pages.length > 1) for (const [i, p] of pages.entries()) expect(p.split("\n").filter((l) => l.trim()).length, `${format} página ${i + 1}`).toBeGreaterThan(10);
      }
      const prep = planMealPrep(days, book, foods, { cookDays: [WEEK[0], WEEK[3]], minutes: 360, maxPreps: 8, freeze: true, daily: false });
      const prepBuf = await renderPrepPdf(prep, { bw: false, name: null, generatedAt: "13-12-2026 10:00", planId: plan.id, version: 1, start: WEEK[0], end: WEEK[6], inputs: { cookDays: [WEEK[0], WEEK[3]], minutes: 360, maxPreps: 8, freeze: true, daily: false }, group: "Casa" });
      if (process.env.D1_PDF_DIR) writeFileSync(path.join(process.env.D1_PDF_DIR, `grupo-${members.length}-meal-prep.pdf`), prepBuf);
      const prepPages = text(prepBuf);
      expect(prepPages.join("\n")).not.toMatch(/· 1 porción\n/);
    });

  it.skipIf(!hasPdftotext)("PDF: la fuente se carga una sola vez y el documento solo incrusta Inter", async () => {
    const { days } = group([ANA, BETO, CAMI, DANI]);
    const plan = { id: randomUUID(), period: "semana", start: WEEK[0], end: WEEK[6], version: 1, status: "activa", createdAt: "", updatedAt: "", shownVersion: 1, days: days.map((d) => ({ ...d, refs: [] })), totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: null, days: 7, okDays: 7 }, inputs: {}, catalogVersion: raw.version, recipesVersion: book.version, versions: [] } as unknown as PlanView;
    // Antes de la fase D cada doc.font() volvía a abrir y decodificar el archivo (~6 s en el PDF familiar mensual).
    const doc = newDoc(false, "x") as unknown as { font: (n: string) => unknown; _fontFamilies: Record<string, unknown> };
    for (const k of ["r", "m", "s", "b"]) doc.font(k);
    // pdfkit solo reutiliza la fuente ya decodificada si quedó guardada con su nombre registrado.
    for (const k of ["r", "m", "s", "b"]) expect(doc._fontFamilies[k], k).toBeDefined();
    const buf = await renderPlanPdf(plan, { format: "a", bw: false, name: null, kcal: false, macros: false, times: true, equivalences: false, shopping: true, qr: false, appUrl: "https://eat4fun.cl", generatedAt: "13-12-2026 10:00", family: { group: "Casa", qrPath: "/juntos/minuta/x" } }, { book, foods, alternatives: () => [], shopping: null });
    const dir = mkdtempSync(path.join(tmpdir(), "e4f-pdf-"));
    const f = path.join(dir, "x.pdf");
    writeFileSync(f, buf);
    const fonts = execFileSync("pdffonts", [f]).toString();
    expect(fonts).toMatch(/Inter/);
    expect(fonts).not.toMatch(/Helvetica/);
  });

  it("un líquido en ml usa su densidad: la minuta y el diario calculan la misma energía", () => {
    const oil = { id: "aceite", name: "Aceite", category: "grasas", state: "procesado", basis: "ml", per100: { kcal: 884, protein: 0, carbs: 0, fat: 100, fiber: 0 }, portions: [], usable: true, gPerMl: 0.913 } as const;
    // 5 ml de aceite = 4,565 g → 40 kcal (no 44, que sería tratar los ml como gramos).
    expect(itemOf({ ...oil, portions: [] }, 5).kcal).toBe(40);
    expect(itemOf({ ...oil, portions: [], gPerMl: null }, 5).kcal).toBe(44);
  });
});
