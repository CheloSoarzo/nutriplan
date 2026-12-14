import { describe, expect, it } from "vitest";
import { bestOption } from "./plan-meal-editor";

describe("bestOption: la opción que pidió la persona en el chat", () => {
  const opts = [{ title: "Lentejas guisadas con arroz" }, { title: "Pollo con quinoa y brócoli" }, { title: "Cazuela de vacuno" }];
  it("elige por lo pedido e ignora el plato actual y palabras de relleno", () => {
    expect(bestOption(opts, "¿Qué almuerzo hoy con pollo? Sí, no quiero cazuela. Ya cámbialo", "Cazuela de ave")?.title).toBe("Pollo con quinoa y brócoli");
  });
  it("sin nada reconocible no elige (se muestran las opciones)", () => {
    expect(bestOption(opts, "sí, cámbialo", "Cazuela de ave")).toBeNull();
  });
});
