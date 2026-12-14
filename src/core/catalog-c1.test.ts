// Fase C1: catálogo verificable, trazabilidad, valores desconocidos, recetas, preferencias y estilo de vida.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gramsFor, itemNutrients, type FoodData } from "@/core/meal-log";
import { searchCatalog, type Searchable } from "@/core/food-search";
import { FOOD_INFO, rulesFor, type FoodPreference } from "@/core/restrictions";
import { sanitizeLifestyle, lifestyleProgress } from "@/core/lifestyle";
import { CATALOG_INDEX, CATALOG_VERSION } from "@/lib/catalog-index.generated";
import { localParser } from "@/adapters/ai";

type Food = {
  id: string;
  name: string;
  synonyms: string[];
  category: string;
  state: string;
  basis: "g" | "ml";
  density?: { gPerMl: number } | null;
  per100: Record<string, number | null>;
  kcalSource: string;
  kcalAtwater: number | null;
  ingredients: { id: string; g: number }[] | null;
  allergens: { contains: string[]; mayContain: string[]; info: string };
  source: { name: string; fdcId: number | null; license: string; published: string | null };
  verification: string;
  planningOk: boolean;
  hidden?: boolean;
};
const catalog = JSON.parse(readFileSync(path.join(process.cwd(), "db/catalog/catalogo.json"), "utf8")) as {
  version: string;
  sources: { sha256: string; license: string }[];
  foods: Food[];
};
const byId = new Map(catalog.foods.map((f) => [f.id, f]));
const visible = catalog.foods.filter((f) => !f.hidden);

describe("catálogo (fase C1)", () => {
  it("tiene al menos 500 alimentos visibles, sin ids ni nombres repetidos", () => {
    expect(visible.length).toBeGreaterThanOrEqual(500);
    expect(new Set(catalog.foods.map((f) => f.id)).size).toBe(catalog.foods.length);
    expect(new Set(catalog.foods.map((f) => f.name.toLowerCase())).size).toBe(catalog.foods.length);
    expect(CATALOG_VERSION).toBe(catalog.version);
    expect(CATALOG_INDEX.length).toBe(catalog.foods.length);
  });

  it("cada alimento de USDA conserva su FDC id, fuente, licencia y fecha; sin duplicar FDC ids", () => {
    const usda = catalog.foods.filter((f) => f.verification === "fuente_oficial");
    expect(usda.length).toBeGreaterThanOrEqual(500);
    for (const f of usda) {
      expect(f.source.fdcId, f.id).toBeGreaterThan(0);
      expect(f.source.license).toMatch(/CC0/);
      expect(f.source.name).toMatch(/FoodData Central/);
      expect(f.source.published).toBeTruthy();
    }
    expect(new Set(usda.map((f) => f.source.fdcId)).size).toBe(usda.length);
    expect(catalog.sources[0].sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("un valor desconocido queda null, nunca cero (y se propaga a las recetas)", () => {
    const unknownSugar = catalog.foods.filter((f) => f.per100.sugars === null);
    expect(unknownSugar.length).toBeGreaterThan(0);
    // El aceite de palta no informa azúcares en USDA: no se inventa un 0.
    expect(byId.get("aceite_palta")!.per100.sugars).toBeNull();
    // Una receta con un ingrediente sin azúcares informados no puede afirmar su total.
    expect(byId.get("completo_italiano")!.per100.sugars).toBeNull();
    // Todos los alimentos aptos para planificar tienen energía y macronutrientes conocidos.
    for (const f of visible.filter((x) => x.planningOk))
      for (const k of ["kcal", "protein", "carbs", "fat"]) expect(f.per100[k], `${f.id}.${k}`).not.toBeNull();
  });

  it("energía declarada por la fuente, distinta de Atwater 4/4/9 (el alcohol no cuadra con 4/4/9)", () => {
    const vino = byId.get("vino_tinto")!;
    expect(vino.kcalSource).toBe("declarada");
    expect(vino.per100.kcal).toBe(85);
    expect(vino.kcalAtwater).toBeLessThan(20);
    const food: FoodData = { ref: "catalog:vino_tinto", name: vino.name, per100: { kcal: 85, protein: 0.07, carbs: 2.61, fat: 0, fiber: 0 }, basis: "ml", portionGrams: null, portionName: null, source: "USDA", estimated: false, density: 0.994 } as FoodData;
    // 150 ml de vino ≈ 149 g → 127 kcal (declaradas), no los ~16 de 4/4/9.
    const g = gramsFor(food, 150, "ml")!;
    expect(g).toBeCloseTo(149.1, 0);
    expect(itemNutrients(food, g).kcal).toBeCloseTo(126.7, 0);
  });

  it("los líquidos tienen densidad tomada de las medidas de USDA", () => {
    const leche = byId.get("leche")!;
    expect(leche.basis).toBe("ml");
    expect(leche.density?.gPerMl).toBeGreaterThan(1);
    expect(leche.density?.gPerMl).toBeLessThan(1.1);
  });

  it("diferencia crudo, cocido y procesado", () => {
    expect(byId.get("papa")!.state).toBe("cocido");
    expect(byId.get("papa_cruda")!.state).toBe("crudo");
    expect(new Set(catalog.foods.map((f) => f.state))).toEqual(new Set(["crudo", "cocido", "procesado", "preparacion"]));
  });

  it("las recetas chilenas se arman con ingredientes del catálogo y declaran sus supuestos", () => {
    const recipes = catalog.foods.filter((f) => f.verification === "receta_referencia");
    expect(recipes.length).toBeGreaterThanOrEqual(30);
    for (const r of recipes) {
      expect(r.ingredients?.length, r.id).toBeGreaterThan(0);
      for (const i of r.ingredients!) expect(byId.has(i.id), `${r.id} → ${i.id}`).toBe(true);
      expect(r.source.fdcId).toBeNull();
    }
    for (const id of ["marraqueta", "empanada_pino", "pastel_choclo", "cazuela_vacuno", "completo_italiano", "sopaipilla", "pebre"]) expect(byId.has(id), id).toBe(true);
  });

  it("los alérgenos de una receta salen de sus ingredientes; lo elaborado queda como información incompleta", () => {
    const completo = byId.get("completo_italiano")!;
    expect(completo.allergens.contains).toEqual(expect.arrayContaining(["gluten", "huevo"]));
    expect(completo.allergens.info).toBe("incompleta");
    expect(byId.get("palta")!.allergens.contains).toEqual([]);
  });
});

describe("buscador: nombres chilenos y errores de tipeo (fase C1)", () => {
  const items: Searchable[] = CATALOG_INDEX.filter((r) => !r[8]).map((r) => ({ id: r[0], name: r[1], category: r[2], synonyms: r[7] }));
  const first = (q: string) => searchCatalog(items, q, { limit: 3 })[0]?.id;
  it("«quesillo» no lleva a «huesillo» y «posta negra» lleva a la posta cocida", () => {
    expect(searchCatalog(items, "quesillo", { limit: 5 }).map((f) => f.id)).not.toContain("huesillo");
    expect(first("posta negra")).toBe("carne");
  });
  it("preparaciones chilenas por nombre y con errores", () => {
    expect(first("charquican")).toBe("charquican");
    expect(first("pastel de choclo")).toBe("pastel_choclo");
    expect(first("sopaipiya")).toBe("sopaipilla");
  });
  it("los genéricos llevan a la versión cocida, no a la cruda", () => {
    expect(first("lentejas")).not.toBe("lentejas_crudas");
    expect(first("garbanzos")).not.toBe("garbanzos_crudos");
    expect(first("salmon")).not.toBe("salmon_crudo");
  });
});

describe("texto libre con el catálogo completo (fase C1)", () => {
  it("reconoce preparaciones del catálogo sin IA y no parte «mote con huesillos»", () => {
    const items = localParser.parse("almorcé cazuela de vacuno y mote con huesillos");
    expect(items.map((i) => i.match ?? i.foodId)).toEqual(["cazuela_vacuno", "mote_con_huesillos"]);
  });
  it("lo que no está en el catálogo sigue sin datos (no se inventa)", () => {
    expect(localParser.parse("kimchi")).toEqual([{ label: "Kimchi" }]);
  });
  it("«dos sopaipillas» guarda la cantidad para usar la porción del alimento", () => {
    expect(localParser.parse("comí dos sopaipillas")).toEqual([{ label: "Sopaipilla", match: "sopaipilla", count: 2 }]);
  });
});

describe("reglas con preferencias del selector (fase C1)", () => {
  const P = (kind: FoodPreference["kind"], itemType: FoodPreference["itemType"], itemId: string): FoodPreference => ({ kind, itemType, itemId });

  it("alergia estricta: bloquea lo que contiene y lo que puede contener, y las recetas que lo llevan", () => {
    const r = rulesFor(null, [P("alergia", "alergeno", "huevo")]);
    expect(r.blocked.huevo).toMatch(/contiene huevo/);
    expect(r.blocked.completo_italiano).toBeDefined();
    // La marraqueta «puede contener» huevo (panadería sin ficha): con alergia, se excluye.
    expect(r.blocked.marraqueta).toMatch(/puede contener huevo/);
  });

  it("alergia a un alimento puntual se propaga a las recetas (palta → completo italiano)", () => {
    const r = rulesFor(null, [P("alergia", "alimento", "palta")]);
    expect(r.blocked.palta).toBeDefined();
    expect(r.blocked.completo_italiano).toMatch(/palta/i);
    expect(r.blocked.manzana).toBeUndefined();
  });

  it("intolerancia: excluye lo que contiene, pero no lo que solo «puede contener»", () => {
    const r = rulesFor(null, [P("intolerancia", "alergeno", "lacteos")]);
    expect(r.blocked.leche).toBeDefined();
    expect(r.blocked.marraqueta).toBeUndefined();
  });

  it("«no me gusta» es blando (se evita) y nunca bloquea", () => {
    const r = rulesFor(null, [P("no_gusta", "alimento", "betarraga")]);
    expect(r.blocked.betarraga).toBeUndefined();
    expect(r.avoided.betarraga).toBeDefined();
  });

  it("una alergia nunca queda como favorito aunque se marque «me encanta»", () => {
    const r = rulesFor(null, [P("alergia", "alimento", "palta"), P("encanta", "alimento", "palta"), P("encanta", "alimento", "manzana")]);
    expect(r.liked.palta).toBeUndefined();
    expect(r.liked.manzana).toBeDefined();
  });

  it("patrones: vegetariano excluye carnes y pescados; sin alcohol excluye vino y cerveza", () => {
    const r = rulesFor(null, [P("patron", "patron", "vegetariano"), P("patron", "patron", "sin_alcohol")]);
    expect(r.blocked.carne).toBeDefined();
    expect(r.blocked.salmon).toBeDefined();
    expect(r.blocked.vino_tinto).toBeDefined();
    expect(r.blocked.lentejas_cocidas).toBeUndefined();
  });

  it("con alergias, lo elaborado sin ficha completa lleva aviso de revisar la etiqueta (no se afirma seguro)", () => {
    const r = rulesFor(null, [P("alergia", "alergeno", "mani")]);
    const warned = Object.keys(r.warnings);
    expect(warned.length).toBeGreaterThan(0);
    for (const id of warned) expect(FOOD_INFO[id].complete).toBe(false);
  });

  it("las declaraciones «ninguno» no bloquean nada", () => {
    const r = rulesFor(null, [P("alergia", "ninguno", "ninguno"), P("patron", "ninguno", "ninguno")]);
    expect(Object.keys(r.blocked)).toEqual([]);
  });
});

describe("estilo de vida (fase C1)", () => {
  it("guarda solo campos conocidos y válidos; lo desconocido se descarta", () => {
    const l = sanitizeLifestyle(
      { cookTime: "30", budget: "medio", times: { almuerzo: "13:30", cena: "25:00" }, equipment: ["horno", "jacuzzi"], people: 3, pantry: ["arroz", "<script>"], notas: "texto libre" },
      "2026-12-13T00:00:00.000Z",
    );
    expect(l).toEqual({ cookTime: "30", budget: "medio", times: { almuerzo: "13:30" }, equipment: ["horno"], people: 3, pantry: ["arroz"], updatedAt: "2026-12-13T00:00:00.000Z" });
    expect(sanitizeLifestyle({ people: 99, work: "astronauta" })).toEqual({});
    expect(lifestyleProgress(l).done).toBe(6);
  });
});
