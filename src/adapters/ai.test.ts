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
