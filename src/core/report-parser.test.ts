import { describe, expect, it } from "vitest";
import { detectDevice, parseBodyReport, toBodyEval } from "./report-parser";
import { interpretEval } from "./body";

// Textos de OCR ANONIMIZADOS: mismo formato que el informe Fitdays en español, con valores ficticios.
// Nunca usar aquí informes reales de personas (el repositorio es público).
const LIMPIO = `Informe de análisis de composición corporal. Fitdays
IDENTIFICACIÓN:demo Género:femenino Edad:41 Altura:170cm tiempo de prueba:03/11/2026 09:15:00
Peso 70.2 (53.0-71.8) 100.0 Estándar
masa grasa 21.4 (12.6-20.1) 30.5 Alto
Masa ósea 2.9 (2.6-3.4) 4.1 Estándar
Masa proteica 9.6 (8.0-10.5) 13.7 Estándar
Peso del agua 35.1 (30.0-37.5) 50.0 Estándar
masa muscular 45.6 (38.0-47.9) 65.0 Estándar
Músculo esquelético 26.1 (23.5-28.8) 37.2 Estándar Peso objetivo 64.8 kg
Grado de grasa visceral 7
Tasa metabólica basal 1418 kcal
Peso corporal libre de grasa 48.8 kg
Grasa subcutánea 24.0%
edad corporal 38
WHR 0.84`;

// El OCR de una foto real suele perder decimales, pegar palabras y mover valores a la línea siguiente.
const RUIDOSO = `Informe de análisis de composición corporal. Fiteays
IDENTIFICACIÓN :demo Género:femenino ——— Edad:41 — -Altura:170cm -— tiempo de prueba:03/11/2026 09:15:00
Peso 702 (530-718) 1009 Estándar 691100 Puntos
TORA EAT 2 E *La puntuación total
Masa ósea 2.9(2.6-3.4) 41 Estándar
Peso del agua 351(300:37.5) 500 Estándar
masa muscular 456 (38.0-47,9) 650 Estándar
Músculo esquelético 26.1(23.5-28.8) 372 Estándar Peso objetivo 648 kg
masa grasa(kg) —;— kr] O ae A tasa de grasa corporal
30.5
tasa de grasa 8.0 13.0 18.0 23.0 28.0 33.0 38.0 43.0
Grado de grasa visceral 7
Tasa metabólica basal 1418 kcal
1.6 kg L R 1.6 kg Grasasubcutánea 24.0%
WHR 0.84`;

const value = (r: ReturnType<typeof parseBodyReport>, k: string) => r.fields.find((f) => f.key === k)?.value;

describe("lector de informes de bioimpedancia", () => {
  it("lee todos los valores del informe Fitdays y la fecha", () => {
    const r = parseBodyReport(LIMPIO);
    expect(r.device).toBe("Fitdays");
    expect(r.date).toBe("2026-11-03");
    expect(value(r, "weightKg")).toBe(70.2);
    expect(value(r, "fatKg")).toBe(21.4);
    expect(value(r, "fatPct")).toBe(30.5);
    expect(value(r, "muscleKg")).toBe(26.1);
    expect(value(r, "muscleMassKg")).toBe(45.6);
    expect(value(r, "waterPct")).toBe(50);
    expect(value(r, "visceral")).toBe(7);
    expect(value(r, "bmrKcal")).toBe(1418);
    expect(value(r, "ffmKg")).toBe(48.8);
    expect(value(r, "subcutaneousPct")).toBe(24);
    expect(value(r, "whr")).toBe(0.84);
    expect(r.warnings).toEqual([]);
  });

  it("no extrae datos de identificación (nombre, género, edad, estatura)", () => {
    const r = parseBodyReport(LIMPIO);
    const json = JSON.stringify(r);
    expect(json).not.toMatch(/demo|femenino|"edad"|altura|170/i);
    // "Peso objetivo" no se confunde con el peso.
    expect(value(r, "weightKg")).not.toBe(64.8);
  });

  it("recupera decimales perdidos y valores en la línea siguiente, marcándolos para revisar", () => {
    const r = parseBodyReport(RUIDOSO);
    expect(r.device).toBe("Fitdays");
    expect(value(r, "weightKg")).toBe(70.2);
    expect(value(r, "muscleMassKg")).toBe(45.6);
    expect(value(r, "waterPct")).toBe(50);
    expect(value(r, "fatPct")).toBe(30.5);
    expect(value(r, "subcutaneousPct")).toBe(24);
    expect(r.fields.find((f) => f.key === "weightKg")?.confidence).toBe("media");
  });

  it("descarta lecturas imposibles en vez de inventarlas", () => {
    const r = parseBodyReport("Peso 9999 (61.2-82.8)\nGrado de grasa visceral 95");
    expect(value(r, "weightKg")).toBeUndefined();
    expect(value(r, "visceral")).toBeUndefined();
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it("detecta incoherencias entre peso, masa grasa y masa libre de grasa", () => {
    const r = parseBodyReport(LIMPIO.replace("48.8 kg", "55.0 kg"));
    expect(r.warnings[0]).toMatch(/no cuadran/);
    expect(r.fields.find((f) => f.key === "ffmKg")?.confidence).toBe("baja");
  });

  it("arma la evaluación y avisa si la anterior es de otro equipo", () => {
    const r = parseBodyReport(LIMPIO);
    const e = toBodyEval(r, {}, "2026-11-03")!;
    expect(e).toMatchObject({ weightKg: 70.2, fatPct: 30.5, muscleKg: 26.1, visceral: 7, waterPct: 50, device: "Fitdays" });
    const prev = { ...e, date: "2026-10-01", device: "InBody" };
    expect(interpretEval(e, prev)[0].text).toMatch(/Cada equipo mide distinto/);
    expect(detectDevice("InBody570 Result Sheet")).toBe("InBody");
  });
});
