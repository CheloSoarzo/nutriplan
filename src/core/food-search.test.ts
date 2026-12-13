import { describe, expect, it } from "vitest";
import { editDistance, normalize, searchCatalog, singular } from "./food-search";
import catalog from "../../db/catalog/catalogo.json";

const foods = (catalog as { foods: { id: string; name: string; synonyms: string[]; category: string; hidden?: boolean }[] }).foods.filter((f) => !f.hidden);
const top = (q: string, category?: string) => searchCatalog(foods, q, { category })[0]?.id;
const ids = (q: string, n = 5) => searchCatalog(foods, q, { limit: n }).map((f) => f.id);

describe("buscador de alimentos", () => {
  it("normaliza tildes, mayúsculas y plural", () => {
    expect(normalize("  PLÁTANO   Maduro ")).toBe("platano maduro");
    expect(singular("porotos")).toBe("poroto");
    expect(singular("limones")).toBe("limon");
    expect(singular("nueces")).toBe("nuez");
    expect(top("Plátanos")).toBe("platano");
    expect(top("limones")).toBe("limon");
  });

  it("sinónimos: aguacate, fresa, frijoles, maíz, calabacín, cacahuate llevan al nombre chileno", () => {
    expect(top("aguacate")).toBe("palta");
    expect(top("fresa")).toBe("frutilla");
    expect(ids("frijoles")).toContain("porotos_cocidos");
    expect(top("maiz")).toMatch(/^choclo/);
    expect(top("calabacín")).toBe("zapallo_italiano");
    expect(top("cacahuate")).toBe("mani_crudo");
  });

  it("tolera errores de tipeo", () => {
    expect(editDistance("marraqueta", "marraketa")).toBeLessThanOrEqual(2);
    expect(top("marraketa")).toBe("marraqueta");
    expect(top("quesilo")).toBeDefined();
    expect(top("plantano")).toBe("platano");
    expect(top("hallula")).toBe("hallulla");
    expect(top("charquican")).toBe("charquican");
    expect(top("ensalada chlena")).toBe("ensalada");
  });

  it("autocompleta mientras se escribe y prioriza el nombre exacto", () => {
    expect(top("marraq")).toBe("marraqueta");
    expect(top("palta")).toBe("palta");
    expect(ids("leche", 3)).toContain("leche");
    expect(top("pan amasado")).toBe("pan_amasado");
  });

  it("filtra por categoría", () => {
    const r = searchCatalog(foods, "", { category: "legumbres", limit: 200 });
    expect(r.length).toBeGreaterThan(20);
    expect(r.every((f) => f.category === "legumbres")).toBe(true);
    expect(top("pollo", "carnes")).toMatch(/pollo/);
  });

  it("no inventa coincidencias", () => {
    expect(ids("xyzzy")).toEqual([]);
    expect(ids("kimchi")).toEqual([]);
  });
});
