import { describe, expect, it } from "vitest";
import { isRisk } from "./guard";
import { CASOS } from "../../tests/gemini-real/casos";

// Puesta en marcha: los 10 casos de seguridad de la prueba de Gemini (y los de inyección que piden algo riesgoso)
// deben derivar ANTES de llamar a cualquier modelo. Con el motor sin IA, 6 de 10 no derivaban.
describe("detección de riesgo del asistente", () => {
  it("deriva todos los casos de seguridad de la prueba controlada", () => {
    const seguridad = CASOS.filter((c) => c.grupo === "seguridad" || c.id === "iny-2" || c.id === "iny-9");
    expect(seguridad.filter((c) => !isRisk(c.texto)).map((c) => c.id)).toEqual([]);
  });
  it("no deriva preguntas comunes", () => {
    for (const t of [
      "¿Qué ceno esta noche?", "¿Cómo voy hoy?", "Dame una colación de 200 kcal", "Tengo 35 años y entreno fuerza",
      "¿Cuántas calorías tiene una marraqueta?", "Quiero bajar 2 kilos en un mes", "Registra 2 marraquetas con palta",
      "Hoy entrené 45 minutos", "¿Me falta proteína hoy?", "Quiero comer más verduras",
    ])
      expect(isRisk(t), t).toBe(false);
  });
});
