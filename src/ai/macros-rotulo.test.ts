// Cierre A5: los macronutrientes siempre dicen cuál son y su unidad.
import { describe, expect, it } from "vitest";
import { fillFigures } from "./figures";

const f = { estimado_proteina: "9 g", estimado_carbohidratos: "60 g", estimado_grasas: "8 g", estimado_kcal: "350 kcal", restante_proteina: "40 g", objetivo_proteina: "150 g", consumido_proteina: "30 g" };
const r = (t: string) => fillFigures(t, f).text;

describe("cierre A5: macros con nombre y unidad", () => {
  it("una lista de cifras sueltas queda rotulada", () => {
    expect(r("Son {estimado_kcal}: {estimado_proteina}, {estimado_carbohidratos} y {estimado_grasas}.")).toBe(
      "Son 350 kcal: 9 g de proteína, 60 g de carbohidratos y 8 g de grasas.",
    );
  });
  it("no repite el nombre si el texto ya lo dice antes o después", () => {
    expect(r("Te faltan {restante_proteina} de proteína.")).toBe("Te faltan 40 g de proteína.");
    expect(r("Proteína: {estimado_proteina}; carbohidratos: {estimado_carbohidratos}.")).toBe("Proteína: 9 g; carbohidratos: 60 g.");
    expect(r("con {estimado_proteina} proteína")).toBe("con 9 g proteína");
  });
  it("también en una resta hecha por el sistema", () => {
    expect(r("Te quedan {objetivo_proteina - consumido_proteina}.")).toBe("Te quedan 120 g de proteína.");
  });
});
