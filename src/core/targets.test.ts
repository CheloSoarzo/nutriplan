import { describe, expect, it } from "vitest";
import { ageOn, computeTargets, profileProblem, type BodyProfile } from "./targets";
import { DAY_FACTOR, restingKcal, safetyFor, sanitizeBody, targetsFor } from "./targets";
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

describe("seguridad nutricional (SEG-10)", () => {
  const base = {
    name: "Prueba",
    birthDate: "1990-01-01",
    sex: "femenino" as const,
    heightCm: 165,
    weightKg: 62,
    goal: "Bajar grasa" as const,
    sports: [],
    restrictions: [],
    allergies: "",
    dislikes: "",
    mealsPerDay: "4",
    health: [] as string[],
    competition: null,
    updatedAt: "2026-12-13T00:00:00Z",
  };
  const T = "2026-12-13";

  it("bajo peso con «Bajar grasa»: sin déficit y con aviso", () => {
    const p = { ...base, birthDate: "1956-01-01", heightCm: 150, weightKg: 40 };
    const s = safetyFor(p);
    expect(s.noDeficit).toBe(true);
    const t = computeTargets(p, T);
    expect(t.descanso.kcal).toBeGreaterThanOrEqual(Math.round(restingKcal(p, T) * DAY_FACTOR.descanso) - 20);
  });

  it("embarazo, lactancia, trastorno alimentario o enfermedad renal: sin plan calórico automático", () => {
    for (const h of ["Embarazo o lactancia", "Trastorno alimentario (actual o pasado)", "Enfermedad renal"]) {
      const p = { ...base, health: [h] };
      const s = safetyFor(p);
      expect(s.planBlocked).toBe(true);
      expect(s.noDeficit).toBe(true);
      expect(s.notices.join(" ")).toMatch(/médico|profesional|equipo de salud|nutricionista/);
      expect(targetsFor(p, T)).toBeNull();
    }
  });

  it("enfermedad renal: no se entrega ninguna meta de proteína (se deriva)", () => {
    const p = { ...base, goal: "Ganar músculo" as const, health: ["Enfermedad renal"] };
    expect(targetsFor(p, T)).toBeNull();
    expect("proteinPerKg" in safetyFor(p)).toBe(false);
  });

  it("diabetes o hipertensión: plan general con aviso, no bloqueado", () => {
    const p = { ...base, health: ["Diabetes"] };
    expect(safetyFor(p).planBlocked).toBe(false);
    expect(targetsFor(p, T)).not.toBeNull();
  });

  it("el servidor valida el perfil: menores, datos absurdos y objetivo inválido", () => {
    expect(sanitizeBody({ ...base, birthDate: "2012-01-01" }, T)).toEqual({ problem: "eat4fun es solo para mayores de 18 años." });
    expect("problem" in sanitizeBody({ ...base, weightKg: 900 }, T)).toBe(true);
    expect("problem" in sanitizeBody({ ...base, goal: "Ayunar" }, T)).toBe(true);
    expect("problem" in sanitizeBody("hola", T)).toBe(true);
    const ok = sanitizeBody({ ...base, health: ["Diabetes", "<script>"], allergies: "x".repeat(5000) }, T);
    expect("body" in ok && ok.body.health).toEqual(["Diabetes"]);
    expect("body" in ok && ok.body.allergies.length).toBe(300);
  });
});
