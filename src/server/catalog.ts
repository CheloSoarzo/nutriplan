// Catálogo nutricional (fase C1). La fuente en funcionamiento es PostgreSQL (app.food, importado desde
// db/catalog/catalogo.json). Se mantiene en memoria y se relee cada 10 minutos. Sin base configurada
// (desarrollo sin Docker o pruebas unitarias) se lee el mismo archivo del repositorio.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { FoodData } from "@/core/meal-log";
import { searchCatalog } from "@/core/food-search";
import { hasDatabase, sharedDb } from "./db";

export type Per100 = {
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  fiber: number | null;
  sugars: number | null;
  sodiumMg: number | null;
  satFat: number | null;
};

export type CatalogFood = {
  id: string;
  name: string;
  sourceName: string | null;
  synonyms: string[];
  category: string;
  subcategory: string;
  state: "crudo" | "cocido" | "procesado" | "preparacion";
  basis: "g" | "ml";
  density?: { gPerMl: number; from: string } | null;
  per100: Per100;
  kcalSource: "declarada" | "atwater" | "receta";
  kcalAtwater: number | null;
  portions: { name: string; g: number; source: string }[];
  ingredients: { id: string; name: string; g: number }[] | null;
  yieldG?: number | null;
  assumptions?: string | null;
  allergens: { contains: string[]; mayContain: string[]; info: "completa" | "incompleta" };
  source: { name: string; dataset: string; fdcId: number | null; ndb: number | null; published: string | null; category: string | null; license: string };
  verification: "fuente_oficial" | "receta_referencia" | "incompleto" | "demostracion";
  planningOk: boolean;
  hidden?: boolean;
  updatedAt: string;
};

type Loaded = { foods: CatalogFood[]; byId: Map<string, CatalogFood>; version: string; at: number; from: "postgres" | "archivo" };
let cache: Loaded | null = null;
let loading: Promise<Loaded> | null = null;
const REFRESH_MS = 10 * 60_000;

function index(foods: CatalogFood[], version: string, from: Loaded["from"]): Loaded {
  return { foods, byId: new Map(foods.map((f) => [f.id, f])), version, at: Date.now(), from };
}

function fromFile(): Loaded {
  const file = path.join(process.cwd(), "db/catalog/catalogo.json");
  const c = JSON.parse(readFileSync(file, "utf8")) as { version: string; foods: CatalogFood[] };
  return index(c.foods, c.version, "archivo");
}

type FoodRow = {
  id: string; name: string; source_name: string | null; synonyms: string[]; category: string; subcategory: string;
  state: CatalogFood["state"]; basis: "g" | "ml"; density: CatalogFood["density"]; per100: Per100; kcal_source: CatalogFood["kcalSource"];
  kcal_atwater: string | null; portions: CatalogFood["portions"]; ingredients: CatalogFood["ingredients"]; yield_g: string | null;
  assumptions: string | null; allergens: CatalogFood["allergens"]; source: CatalogFood["source"]; verification: CatalogFood["verification"];
  planning_ok: boolean; hidden: boolean; catalog_version: string; updated_at: Date | string;
};

async function fromDb(): Promise<Loaded> {
  const r = await sharedDb().query<FoodRow>("select * from app.food where active order by id");
  if (!r.rows.length) return fromFile(); // base nueva sin importar todavía: no dejar la app sin catálogo
  const foods = r.rows.map(
    (x): CatalogFood => ({
      id: x.id,
      name: x.name,
      sourceName: x.source_name,
      synonyms: x.synonyms,
      category: x.category,
      subcategory: x.subcategory,
      state: x.state,
      basis: x.basis,
      density: x.density,
      per100: x.per100,
      kcalSource: x.kcal_source,
      kcalAtwater: x.kcal_atwater === null ? null : Number(x.kcal_atwater),
      portions: x.portions,
      ingredients: x.ingredients,
      yieldG: x.yield_g === null ? null : Number(x.yield_g),
      assumptions: x.assumptions,
      allergens: x.allergens,
      source: x.source,
      verification: x.verification,
      planningOk: x.planning_ok,
      hidden: x.hidden,
      updatedAt: typeof x.updated_at === "string" ? x.updated_at : x.updated_at.toISOString().slice(0, 10),
    }),
  );
  return index(foods, r.rows[0].catalog_version, "postgres");
}

/** Catálogo vigente. Si la base falla al refrescar, se sigue con lo que hay en memoria. */
export async function loadCatalog(): Promise<Loaded> {
  if (cache && Date.now() - cache.at < REFRESH_MS) return cache;
  loading ??= (async () => {
    try {
      cache = hasDatabase() ? await fromDb() : fromFile();
    } catch (e) {
      if (!cache) throw e;
      cache = { ...cache, at: Date.now() };
    }
    return cache;
  })().finally(() => {
    loading = null;
  });
  return loading;
}

/** Para pruebas: olvida el catálogo en memoria. */
export function resetCatalogCache() {
  cache = null;
}

export async function getCatalogFood(id: string): Promise<CatalogFood | null> {
  return (await loadCatalog()).byId.get(id) ?? null;
}

const SOURCE_LABEL: Record<CatalogFood["verification"], string> = {
  fuente_oficial: "USDA FoodData Central",
  receta_referencia: "Receta de referencia eat4fun (valor aproximado)",
  incompleto: "USDA FoodData Central (datos incompletos)",
  demostracion: "Valor de demostración sin fuente verificada",
};

/** Formato del diario. null si faltan macros: un alimento incompleto no se registra con valores inventados. */
export function toFoodData(f: CatalogFood): FoodData | null {
  const p = f.per100;
  if (p.protein == null || p.carbs == null || p.fat == null) return null;
  const portion = f.portions[0] ?? null;
  return {
    ref: `catalog:${f.id}`,
    name: f.name,
    per100: { kcal: p.kcal, protein: p.protein, carbs: p.carbs, fat: p.fat, fiber: p.fiber },
    basis: f.basis,
    density: f.density?.gPerMl ?? null,
    portionGrams: portion?.g ?? null,
    portionName: portion?.name ?? null,
    source: f.source.fdcId ? `${SOURCE_LABEL[f.verification]} #${f.source.fdcId}` : SOURCE_LABEL[f.verification],
    estimated: f.verification !== "fuente_oficial",
  };
}

export async function catalogFoodData(id: string): Promise<FoodData | null> {
  const f = await getCatalogFood(id);
  return f ? toFoodData(f) : null;
}

/**
 * Qué peso indica el catálogo (corrección C1 → C2). USDA informa la PARTE COMESTIBLE: sin cáscara, hueso, carozo ni
 * desechos. No informa peso bruto, así que nunca se muestra uno. Crudo y cocido son alimentos distintos del catálogo.
 */
export const WEIGHT_LABEL: Record<CatalogFood["state"], string> = {
  crudo: "peso comestible crudo (sin cáscara, hueso ni desechos)",
  cocido: "peso cocido, listo para comer",
  procesado: "peso del producto tal como se come",
  preparacion: "peso de la preparación lista",
};

/** Ficha liviana para listas y el buscador del teléfono. */
export function foodCard(f: CatalogFood) {
  const d = toFoodData(f);
  return {
    ...(d ?? { ref: `catalog:${f.id}`, name: f.name }),
    id: f.id,
    category: f.category,
    subcategory: f.subcategory,
    state: f.state,
    weightLabel: WEIGHT_LABEL[f.state],
    portions: f.portions.map((p) => ({ name: p.name, g: p.g })),
    allergens: f.allergens,
    verification: f.verification,
    kcalSource: f.kcalSource,
    usable: !!d,
  };
}
export type FoodCard = ReturnType<typeof foodCard>;

export async function searchCatalogFoods(q: string, opts: { category?: string | null; limit?: number; boost?: Map<string, number> } = {}) {
  const { foods } = await loadCatalog();
  return searchCatalog(
    foods.filter((f) => !f.hidden),
    q,
    opts,
  );
}

/**
 * Cierre A5: porción estándar y valores por 100 g para que el asistente sume preparaciones del catálogo (sopaipilla,
 * charquicán…). null si faltan kcal o macros o no hay porción: un dato incompleto no se completa inventando.
 */
export async function catalogPortionLookup(): Promise<(id: string) => import("@/ai/types").CatalogPortion | null> {
  const { byId } = await loadCatalog();
  return (id) => {
    const f = byId.get(id);
    const p = f?.per100;
    const portion = f?.portions[0];
    if (!f || f.hidden || !p || p.kcal == null || p.protein == null || p.carbs == null || p.fat == null || !portion?.g) return null;
    return { name: f.name, per100: { kcal: p.kcal, protein: p.protein, carbs: p.carbs, fat: p.fat }, portion: { name: portion.name, g: portion.g } };
  };
}
