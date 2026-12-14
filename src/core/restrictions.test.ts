import { describe, expect, it } from "vitest";
import { compatibleMeal, rulesFor, splitTerms, FOOD_INFO } from "./restrictions";
import { CATALOG } from "@/mocks/catalog";
import { buildDay, TARGETS } from "@/mocks/plan";
import { shoppingList } from "@/lib/shopping";
import type { Training } from "./day-type";

const DATES = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
const SESSIONS: Training[][] = [
  [],
  [{ id: "a", date: "", sport: "Pesas", time: "18:00", durationMin: 60, done: false }],
  [{ id: "b", date: "", sport: "Running", time: "07:00", durationMin: 50, done: false }],
  [{ id: "c", date: "", sport: "Ciclismo", time: "08:00", durationMin: 240, done: false }],
  [{ id: "d", date: "", sport: "Running", time: "07:00", durationMin: 80, rpe: 9, done: false }],
];
const everyDay = (rules: ReturnType<typeof rulesFor>) =>
  DATES.flatMap((date) => SESSIONS.map((s) => buildDay(date, s.map((t) => ({ ...t, date })), {}, TARGETS, rules))).flatMap((d) => d.meals);

describe("motor de restricciones", () => {
  it("todo el catálogo tiene etiquetas", () => {
    for (const id of Object.keys(CATALOG)) expect(FOOD_INFO[id], id).toBeDefined();
  });

  it("entiende texto libre con tildes, comas y «y»", () => {
    expect(splitTerms("Maní, mariscos y kiwi")).toEqual(["mani", "mariscos", "kiwi"]);
    expect(splitTerms("Ninguna")).toEqual([]);
    expect(splitTerms("alergia a las nueces")).toEqual(["nueces"]);
  });

  it("alergia a frutos secos bloquea nueces y lo que puede contenerlos", () => {
    const r = rulesFor({ allergies: "nueces" });
    expect(r.blocked.nueces).toMatch(/contiene/);
    expect(r.blocked.pan_integral).toMatch(/puede contener/);
    expect(r.unrecognized).toEqual([]);
  });

  it("lo que no reconoce queda marcado: no se afirma que el plan lo excluya", () => {
    // El kiwi entró al catálogo en la fase C1; la lúcuma todavía no.
    expect(rulesFor({ allergies: "lúcuma" }).unrecognized).toEqual(["lucuma"]);
    expect(rulesFor({ allergies: "kiwi" }).blocked.kiwi).toMatch(/alergia/);
  });

  it("celíaco: ningún día, entrenamiento ni compra lleva gluten", () => {
    const r = rulesFor({ restrictions: ["Celíaco"] });
    const meals = everyDay(r);
    expect(meals.length).toBeGreaterThan(20);
    for (const m of meals) for (const it of m.items) expect(FOOD_INFO[it.foodId].tags, `${m.title}: ${it.foodId}`).not.toContain("gluten");
    const shop = shoppingList(DATES.map((d) => buildDay(d, [], {}, TARGETS, r)));
    expect(shop.map((l) => l.id)).not.toContain("avena");
    expect(shop.map((l) => l.id)).not.toContain("fideos");
  });

  it("vegano: nada de origen animal en la minuta de ningún tipo de día", () => {
    const meals = everyDay(rulesFor({ restrictions: ["Vegano"] }));
    for (const m of meals)
      for (const it of m.items) expect(FOOD_INFO[it.foodId].tags, `${m.title}: ${it.foodId}`).not.toContain("origen_animal");
  });

  it("alergia a lácteos y huevo a la vez sigue armando días con comida", () => {
    const r = rulesFor({ allergies: "leche, huevo" });
    for (const m of everyDay(r)) for (const it of m.items) expect(r.blocked[it.foodId], `${m.title}`).toBeUndefined();
    expect(buildDay(DATES[0], [], {}, TARGETS, r).meals.length).toBeGreaterThanOrEqual(3);
  });

  it("un cambio de comida guardado antes de declarar la alergia ya no se muestra", () => {
    const plain = buildDay(DATES[0], [], {}, TARGETS);
    const dinner = plain.meals.find((m) => m.slot === "Cena")!;
    const ov = { [dinner.id]: { ...dinner, title: "Salmón", items: [{ foodId: "salmon", grams: 150 }] } };
    const day = buildDay(DATES[0], [], ov, TARGETS, rulesFor({ allergies: "pescado" }));
    expect(day.meals.find((m) => m.id === dinner.id)!.title).not.toBe("Salmón");
  });

  it("“no me gusta” se evita si hay opción, pero no bloquea", () => {
    const r = rulesFor({ dislikes: "palta" });
    expect(r.blocked.palta).toBeUndefined();
    expect(r.avoided.palta).toBeDefined();
    const meal = { title: "x", items: [{ foodId: "palta", grams: 50 }] };
    expect(compatibleMeal(meal, [], r)).toBe(meal);
  });

  it("sin alternativa compatible no inventa: quita lo bloqueado o avisa", () => {
    const r = rulesFor({ allergies: "palta" });
    expect(compatibleMeal({ title: "Palta sola", items: [{ foodId: "palta", grams: 50 }] }, [], r)).toBeNull();
  });
});
