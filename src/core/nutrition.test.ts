import { describe, expect, it } from "vitest";
import { energyFromMacros, isFeasible, labelEnergyIsCoherent } from "./nutrition";
import { TARGETS, WEEK } from "@/mocks/plan";
import { dayPlanned } from "@/lib/meals";

describe("motor nutricional (Fase 1)", () => {
  it("rechaza el objetivo incompatible detectado en la v0.1 (1.930 kcal vs ≈2.194 kcal)", () => {
    expect(isFeasible({ kcal: 1930, protein: 150, carbs: 249, fat: 66.4 })).toBe(false);
  });

  it("cada objetivo por tipo de día cuadra con 4P+4C+9G dentro de ±2 %", () => {
    for (const t of Object.values(TARGETS)) expect(isFeasible(t)).toBe(true);
  });

  it("la minuta de demostración de cada día queda dentro de ±3 % de su objetivo", () => {
    for (const d of WEEK) {
      const p = dayPlanned(d);
      expect(Math.abs(p.kcal - d.target.kcal) / d.target.kcal).toBeLessThan(0.03);
    }
  });

  it("valida etiquetas: energía coherente ±15 %", () => {
    expect(labelEnergyIsCoherent({ kcal: 59, protein: 10.2, carbs: 3.6, fat: 0.4 })).toBe(true);
    expect(labelEnergyIsCoherent({ kcal: 20, protein: 10, carbs: 10, fat: 5 })).toBe(false);
    expect(energyFromMacros({ protein: 1, carbs: 1, fat: 1 })).toBe(17);
  });
});
