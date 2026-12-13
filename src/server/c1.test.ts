// Fase C1: validación de preferencias y favoritos (sin base de datos).
import { describe, expect, it } from "vitest";
import { parsePreferences } from "./preferences";
import { parseFavorite } from "./favorites";

describe("preferencias: validación (fase C1)", () => {
  it("acepta identificadores normalizados y completa el nombre desde el catálogo", () => {
    const r = parsePreferences([
      { kind: "alergia", itemType: "alergeno", itemId: "mani" },
      { kind: "no_gusta", itemType: "alimento", itemId: "betarraga", label: "<b>otro</b>" },
      { kind: "patron", itemType: "patron", itemId: "vegetariano" },
      { kind: "no_consumo", itemType: "categoria", itemId: "carnes" },
      { kind: "intolerancia", itemType: "texto", itemId: "  Ají   de mi abuela " },
    ]);
    expect("items" in r).toBe(true);
    if (!("items" in r)) return;
    expect(r.items.find((i) => i.itemId === "betarraga")?.label).toBe("Betarraga");
    expect(r.items.find((i) => i.itemType === "texto")).toEqual({ kind: "intolerancia", itemType: "texto", itemId: "ají de mi abuela", label: "Ají de mi abuela" });
  });

  it("rechaza lo desconocido: alimento fuera del catálogo, alérgeno inventado, tipo no válido", () => {
    expect(parsePreferences([{ kind: "alergia", itemType: "alimento", itemId: "drop table" }])).toHaveProperty("problem");
    expect(parsePreferences([{ kind: "alergia", itemType: "alergeno", itemId: "kriptonita" }])).toHaveProperty("problem");
    expect(parsePreferences([{ kind: "admin", itemType: "alimento", itemId: "palta" }])).toHaveProperty("problem");
    expect(parsePreferences("todo")).toHaveProperty("problem");
    expect(parsePreferences(Array(201).fill({ kind: "no_gusta", itemType: "texto", itemId: "xx" }))).toHaveProperty("problem");
  });

  it("no guarda contradicciones: «No tengo alergias conocidas» con una alergia, o alergia y favorito a la vez", () => {
    expect(
      parsePreferences([
        { kind: "alergia", itemType: "ninguno", itemId: "x" },
        { kind: "alergia", itemType: "alergeno", itemId: "mani" },
      ]),
    ).toEqual({ problem: expect.stringMatching(/No tengo alergias conocidas/) });
    expect(
      parsePreferences([
        { kind: "alergia", itemType: "alimento", itemId: "palta" },
        { kind: "encanta", itemType: "alimento", itemId: "palta" },
      ]),
    ).toEqual({ problem: expect.stringMatching(/La alergia manda/) });
  });

  it("las declaraciones se normalizan y los repetidos se guardan una vez", () => {
    const r = parsePreferences([
      { kind: "alergia", itemType: "ninguno", itemId: "lo que sea" },
      { kind: "patron", itemType: "ninguno", itemId: "" },
      { kind: "encanta", itemType: "alimento", itemId: "palta" },
      { kind: "encanta", itemType: "alimento", itemId: "palta" },
    ]);
    expect(r).toEqual({
      items: [
        { kind: "alergia", itemType: "ninguno", itemId: "ninguno", label: null },
        { kind: "patron", itemType: "ninguno", itemId: "ninguno", label: null },
        { kind: "encanta", itemType: "alimento", itemId: "palta", label: "Palta" },
      ],
    });
  });
});

describe("favoritos: validación (fase C1)", () => {
  it("acepta una comida habitual con referencias y cantidades; nunca valores nutricionales", () => {
    const r = parseFavorite({ kind: "comida", name: " Desayuno  de siempre ", slot: "desayuno", items: [{ ref: "catalog:huevo", quantity: 2, unit: "unidad", kcal: 9999 }] });
    expect(r).toEqual({ fav: { kind: "comida", name: "Desayuno de siempre", slot: "desayuno", items: [{ ref: "catalog:huevo", quantity: 2, unit: "unidad" }] } });
  });
  it("rechaza referencias o cantidades no válidas", () => {
    expect(parseFavorite({ kind: "comida", name: "x", items: [{ ref: "sql:1;drop", quantity: 1, unit: "g" }] })).toHaveProperty("problem");
    expect(parseFavorite({ kind: "comida", name: "x", items: [{ ref: "catalog:huevo", quantity: 0, unit: "g" }] })).toHaveProperty("problem");
    expect(parseFavorite({ kind: "comida", name: "", items: [{ ref: "catalog:huevo", quantity: 1, unit: "g" }] })).toHaveProperty("problem");
    expect(parseFavorite({ kind: "alimento", ref: "catalog:../../etc" })).toHaveProperty("problem");
    expect(parseFavorite({ kind: "otro" })).toHaveProperty("problem");
  });
});
