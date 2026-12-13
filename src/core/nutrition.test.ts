import { describe, expect, it } from "vitest";
import { energyFromMacros, isFeasible, labelEnergyIsCoherent } from "./nutrition";
import { TARGETS, buildDay, todayIso, weekOf } from "@/mocks/plan";

const WEEK_DATES = weekOf(todayIso());
import type { DayType } from "./nutrition";
import type { Training } from "./day-type";
import { dayPlanned, itemMacros, mealMacros } from "@/lib/meals";
import { roundMacros, sumMacros } from "./nutrition";
import { withinTarget } from "./fit";

describe("motor nutricional (Fase 1)", () => {
  it("rechaza el objetivo incompatible detectado en la v0.1 (1.930 kcal vs ≈2.194 kcal)", () => {
    expect(isFeasible({ kcal: 1930, protein: 150, carbs: 249, fat: 66.4 })).toBe(false);
  });

  it("cada objetivo por tipo de día cuadra con 4P+4C+9G dentro de ±2 %", () => {
    for (const t of Object.values(TARGETS)) expect(isFeasible(t)).toBe(true);
  });

  it("la minuta de cada tipo de día calza con su objetivo: energía ±2 % y cada macro ±5 %", () => {
    const sessions: Record<string, Omit<Training, "id" | "date">[]> = {
      descanso: [],
      fuerza: [{ sport: "Pesas", time: "19:00", durationMin: 60, done: false }],
      aerobico: [{ sport: "Running", time: "07:00", durationMin: 50, done: false }],
      intenso: [{ sport: "Running", time: "07:00", durationMin: 50, rpe: 9, done: false }],
      doble: [
        { sport: "Natación", time: "07:00", durationMin: 45, done: false },
        { sport: "Pesas", time: "19:00", durationMin: 60, done: false },
      ],
      prolongado: [{ sport: "Ciclismo", time: "08:00", durationMin: 130, done: false }],
      competencia: [{ sport: "Running", time: "09:00", durationMin: 80, rpe: 9, done: false, competition: true }],
    };
    for (const date of WEEK_DATES) {
      for (const [type, list] of Object.entries(sessions)) {
        const d = buildDay(date, list.map((t, i) => ({ ...t, id: String(i), date })));
        expect(d.type).toBe(type as DayType);
        const p = dayPlanned(d);
        expect(withinTarget(p, d.target), `${date} ${type} ${JSON.stringify(p)}`).toBe(true);
      }
    }
  });

  it("las sesiones largas reales también calzan (2 h 30 y 4 h de ciclismo, tirada larga temprano)", () => {
    for (const [sport, time, durationMin] of [["Ciclismo", "08:00", 150], ["Ciclismo", "07:00", 240], ["Running", "06:30", 100]] as const) {
      const d = buildDay("2026-12-12", [{ id: "x", date: "2026-12-12", sport, time, durationMin, done: false }]);
      expect(withinTarget(dayPlanned(d), d.target), `${sport} ${durationMin}`).toBe(true);
    }
  });

  it("comidas y día cuadran exacto en pantalla, y la energía es 4P+4C+9G", () => {
    const d = buildDay("2026-12-10", []);
    for (const m of d.meals) expect(mealMacros(m)).toEqual(roundMacros(sumMacros(m.items.map(itemMacros))));
    const p = dayPlanned(d);
    expect(p).toEqual(sumMacros(d.meals.map(mealMacros)));
    expect(Math.abs(p.kcal - energyFromMacros(p))).toBeLessThanOrEqual(d.meals.length * 9);
  });

  it("valida etiquetas: energía coherente ±15 %", () => {
    expect(labelEnergyIsCoherent({ kcal: 59, protein: 10.2, carbs: 3.6, fat: 0.4 })).toBe(true);
    expect(labelEnergyIsCoherent({ kcal: 20, protein: 10, carbs: 10, fat: 5 })).toBe(false);
    expect(energyFromMacros({ protein: 1, carbs: 1, fat: 1 })).toBe(17);
  });
});
