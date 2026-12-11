import { describe, expect, it } from "vitest";
import { ageOn, computeTargets, profileProblem, type BodyProfile } from "./targets";
import { isFeasible } from "./nutrition";

const base: BodyProfile = {
  name: "Prueba", birthDate: "1992-03-14", sex: "masculino", heightCm: 178, weightKg: 81, goal: "Bajar grasa",
  sports: [], restrictions: [], allergies: "", dislikes: "", mealsPerDay: "4", health: [], competition: null, updatedAt: "",
};

describe("objetivos calculados con los datos de la persona", () => {
  it("edad exacta según la fecha", () => {
    expect(ageOn("1992-03-14", "2026-12-11")).toBe(34);
    expect(ageOn("1992-12-12", "2026-12-11")).toBe(33);
  });
  it("cuadran con 4P+4C+9G y suben con el tipo de día", () => {
    const t = computeTargets(base, "2026-12-11");
    for (const m of Object.values(t)) expect(isFeasible(m)).toBe(true);
    expect(t.fuerza.kcal).toBeGreaterThan(t.descanso.kcal);
    expect(t.prolongado.carbs).toBeGreaterThan(t.aerobico.carbs);
    expect(t.descanso.protein).toBe(160);
    // Orden de magnitud razonable para 81 kg bajando grasa (≈1.900–2.100 kcal en descanso).
    expect(t.descanso.kcal).toBeGreaterThan(1800);
    expect(t.descanso.kcal).toBeLessThan(2200);
  });
  it("mujer de 60 kg manteniendo: menos energía y grasa mínima del 20 %", () => {
    const t = computeTargets({ ...base, sex: "femenino", weightKg: 60, heightCm: 163, goal: "Comer mejor" }, "2026-12-11");
    expect(t.descanso.kcal).toBeLessThan(computeTargets(base, "2026-12-11").descanso.kcal);
    expect(t.descanso.fat * 9).toBeGreaterThanOrEqual(t.descanso.kcal * 0.19);
  });
  it("valida datos mínimos y edad", () => {
    expect(profileProblem(base, "2026-12-11")).toBeNull();
    expect(profileProblem({ ...base, birthDate: "2010-01-01" }, "2026-12-11")).toMatch(/18/);
    expect(profileProblem({ ...base, heightCm: 17.8 }, "2026-12-11")).toMatch(/estatura/);
  });
});
