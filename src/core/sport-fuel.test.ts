import { describe, expect, it } from "vitest";
import { carbsPerHour, competitionPrep, fuelPlan } from "./sport-fuel";
import type { Training } from "./day-type";

const t = (p: Partial<Training>): Training => ({ id: "a", date: "2026-12-10", sport: "Running", time: "18:00", durationMin: 60, rpe: 6, done: false, ...p });

describe("estrategia deportiva según la sesión real", () => {
  it("los carbohidratos durante la sesión dependen de la duración y del deporte", () => {
    expect(carbsPerHour(t({ durationMin: 45 }))).toBe(0);
    expect(carbsPerHour(t({ durationMin: 90 }))).toBe(30);
    expect(carbsPerHour(t({ sport: "Ciclismo", durationMin: 130 }))).toBe(60);
    expect(carbsPerHour(t({ sport: "Ciclismo", durationMin: 240 }))).toBe(75);
    expect(carbsPerHour(t({ sport: "Pesas", durationMin: 120 }))).toBe(0);
  });

  it("la cantidad se calcula con el peso de la persona", () => {
    const a = fuelPlan(t({ durationMin: 120 }), [], 60).steps.find((s) => s.when === "antes")!;
    const b = fuelPlan(t({ durationMin: 120 }), [], 90).steps.find((s) => s.when === "antes")!;
    expect(a.detail).toContain("120 g");
    expect(b.detail).toContain("180 g");
  });

  it("entrenando temprano y corto propone algo liviano antes", () => {
    const p = fuelPlan(t({ time: "06:30", durationMin: 50 }), [], 80);
    expect(p.steps[0].title).toMatch(/05:45 · algo liviano/);
  });

  it("con dos sesiones el mismo día y menos de 8 h entre ellas, recarga rápida", () => {
    const am = t({ id: "1", sport: "Natación", time: "07:00", durationMin: 45 });
    const pm = t({ id: "2", sport: "Pesas", time: "13:00" });
    const after = fuelPlan(am, [am, pm], 80).steps.find((s) => s.when === "después")!;
    expect(after.title).toMatch(/Recarga rápida antes de Pesas/);
  });

  it("la carga de carbohidratos solo se indica para competencias de 90 min o más", () => {
    expect(competitionPrep(80, 80)[0].title).toMatch(/no hace falta|alto en carbohidratos/i);
    expect(competitionPrep(80, 80)[0].detail).toMatch(/no hace falta carga/);
    expect(competitionPrep(180, 80)[0].title).toMatch(/Carga de carbohidratos/);
    expect(competitionPrep(180, 80)[0].detail).toContain("800–960 g");
  });
});
