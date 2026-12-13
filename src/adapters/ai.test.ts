import { describe, expect, it } from "vitest";
import { localParser } from "./ai";

describe("parser local de texto", () => {
  it("entiende comidas chilenas comunes sin IA", () => {
    const items = localParser.parse("Almorcé porotos con riendas, una ensalada chilena y media marraqueta");
    expect(items.map((i) => i.foodId)).toEqual(["porotos", "ensalada", "marraqueta"]);
    expect(items.find((i) => i.foodId === "marraqueta")!.grams).toBe(50);
  });

  it("aplica cantidades", () => {
    const items = localParser.parse("dos huevos y una palta");
    expect(items.find((i) => i.foodId === "huevo")!.grams).toBe(110);
  });
});

describe("parser local: alimentos sin datos (fase B)", () => {
  it("«Me comí dos huevos con una marraqueta y un café con leche»: no omite lo desconocido", () => {
    const items = localParser.parse("Me comí dos huevos con una marraqueta y un café con leche");
    expect(items.find((i) => i.foodId === "huevo")).toMatchObject({ grams: 110, count: 2 });
    expect(items.find((i) => i.foodId === "marraqueta")).toMatchObject({ grams: 100 });
    const unknown = items.filter((i) => !i.foodId);
    expect(unknown.map((i) => i.label)).toEqual(["Cafe con leche"]);
    // Nunca se le inventan gramos ni calorías a lo que no está en el catálogo.
    expect(unknown[0].grams).toBeUndefined();
    // La leche del café no se cuenta aparte como 250 ml.
    expect(items.some((i) => i.foodId === "leche")).toBe(false);
  });

  it("palabras de relleno no se vuelven alimentos", () => {
    expect(localParser.parse("hoy almorcé arroz con pollo")).toEqual([
      expect.objectContaining({ foodId: "arroz" }),
      expect.objectContaining({ foodId: "pollo" }),
    ]);
  });

  it("gramos explícitos en un alimento desconocido se conservan", () => {
    expect(localParser.parse("kombucha 300 ml")).toEqual([{ label: "Kombucha", grams: 300 }]);
  });
});
