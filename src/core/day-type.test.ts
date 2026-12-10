import { describe, expect, it } from "vitest";
import { dayTypeFor, type Training } from "./day-type";

const t = (p: Partial<Training>): Training => ({ id: "x", date: "2026-12-10", sport: "Pesas", time: "19:00", durationMin: 60, done: false, ...p });

describe("tipo de día según entrenamientos (descanso por defecto)", () => {
  it("sin entrenamientos es descanso", () => expect(dayTypeFor([])).toBe("descanso"));
  it("caminata o yoga no cambian el día", () => {
    expect(dayTypeFor([t({ sport: "Caminata", durationMin: 120 })])).toBe("descanso");
    expect(dayTypeFor([t({ sport: "Yoga / movilidad" })])).toBe("descanso");
  });
  it("pesas es fuerza", () => expect(dayTypeFor([t({})])).toBe("fuerza"));
  it("resistencia corta es aeróbico; larga es prolongado", () => {
    expect(dayTypeFor([t({ sport: "Running", durationMin: 50 })])).toBe("aerobico");
    expect(dayTypeFor([t({ sport: "Ciclismo", durationMin: 130 })])).toBe("prolongado");
  });
  it("esfuerzo alto es intenso", () => expect(dayTypeFor([t({ sport: "Fútbol", rpe: 9 })])).toBe("intenso"));
  it("dos sesiones son doble sesión", () => expect(dayTypeFor([t({}), t({ sport: "Natación" })])).toBe("doble"));
});
