import { describe, expect, it } from "vitest";
import { anthropometricIndicators, interpretEval, type BodyEval } from "./body";

const base: BodyEval = { date: "2026-11-01", weightKg: 82, fatPct: 22, muscleKg: 36.5, visceral: 9, waterPct: 55 };

describe("interpretEval", () => {
  it("primera evaluación queda como punto de partida", () => {
    const r = interpretEval(base);
    expect(r).toHaveLength(1);
    expect(r[0].text).toMatch(/punto de partida/);
  });

  it("bajar grasa manteniendo músculo se lee como progreso", () => {
    const r = interpretEval({ ...base, date: "2026-12-01", weightKg: 80.5, fatPct: 20.5, muscleKg: 36.6, visceral: 8 }, base);
    expect(r.some((i) => i.tone === "bien" && /Bajaste 1,5 puntos/.test(i.text))).toBe(true);
    expect(r.some((i) => /Masa muscular estable/.test(i.text))).toBe(true);
    expect(r.some((i) => /visceral bajó de 9 a 8/.test(i.text))).toBe(true);
    expect(r.some((i) => i.tone === "atencion")).toBe(false);
  });

  it("cambios chicos se describen como estables, en frase simple", () => {
    const r = interpretEval({ ...base, fatPct: 22.4, muscleKg: 36.3 }, base);
    expect(r[0].text).toBe("Tu grasa corporal se mantiene estable.");
    expect(r.some((i) => i.tone === "atencion")).toBe(false);
  });

  it("pérdida de músculo pide revisar sin diagnosticar", () => {
    const r = interpretEval({ ...base, muscleKg: 35.5 }, base);
    const m = r.find((i) => /masa muscular bajó/.test(i.text));
    expect(m?.tone).toBe("atencion");
    expect(r.map((i) => i.text).join(" ")).not.toMatch(/sarcopenia|obesidad|enfermedad/i);
  });
});

describe("interpretEval: protecciones", () => {
  it("si el peso cambia más de 10 %, pide confirmar que el informe sea de la persona", () => {
    const r = interpretEval({ ...base, weightKg: 64 }, base);
    expect(r[0].tone).toBe("atencion");
    expect(r[0].text).toMatch(/Confirma que el informe sea tuyo/);
  });
});

describe("anthropometricIndicators", () => {
  it("calcula IMC, cintura/talla y cintura/cadera", () => {
    const r = anthropometricIndicators({ date: "2026-12-01", weightKg: 81, heightCm: 178, waistCm: 89, hipCm: 100 });
    expect(r.map((i) => i.label)).toEqual(["IMC", "Cintura / talla", "Cintura / cadera"]);
    expect(r[0].value).toBe("25,6");
    expect(r[1].value).toBe("0,50");
    expect(r[1].tone).toBe("atencion");
    expect(r[1].note).toMatch(/0,5 o más/);
    expect(r[2].value).toBe("0,89");
  });

  it("sin datos suficientes no inventa indicadores", () => {
    expect(anthropometricIndicators({ date: "2026-12-01", waistCm: 90 })).toEqual([]);
  });
});
