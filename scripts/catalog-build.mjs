// Construye db/catalog/catalogo.json desde los archivos oficiales de USDA FoodData Central (SR Legacy, CC0),
// la selección curada (db/catalog/seleccion-fdc.tsv), la clasificación de alérgenos y las recetas chilenas.
// No consulta internet: los archivos de USDA se descargan aparte (ver db/catalog/FUENTES.md).
//
// Uso: node scripts/catalog-build.mjs /ruta/FoodData_Central_sr_legacy_food_json_2018-04.json
//
// También genera src/lib/catalog-index.generated.ts (nombres, categorías, etiquetas y sinónimos para el teléfono)
// y src/lib/plan-foods.generated.ts (valores de los alimentos que usa la minuta actual).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const SR_PATH = process.argv[2];
if (!SR_PATH) {
  console.error("Falta la ruta al JSON de SR Legacy de USDA FoodData Central.");
  process.exit(1);
}
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const cat = (f) => path.join(root, "db/catalog", f);
const BUILT_AT = process.env.CATALOG_DATE ?? new Date().toISOString().slice(0, 10);

const srRaw = fs.readFileSync(SR_PATH);
const srSha = crypto.createHash("sha256").update(srRaw).digest("hex");
const srFoods = JSON.parse(srRaw.toString("utf8")).SRLegacyFoods;
const byFdc = new Map(srFoods.map((f) => [f.fdcId, f]));

// --- Nutrientes (id de nutriente de FDC) ---------------------------------------------------------------------
const N = { kcal: 1008, protein: 1003, fat: 1004, carbs: 1005, fiber: 1079, sugars: 2000, sodium: 1093, satFat: 1258 };
function nutrientsOf(f) {
  const m = new Map();
  for (const n of f.foodNutrients ?? []) if (typeof n.amount === "number") m.set(n.nutrient?.id, n.amount);
  const get = (id) => (m.has(id) ? round(m.get(id), id === N.sodium ? 0 : 2) : null);
  return {
    kcal: get(N.kcal),
    protein: get(N.protein),
    carbs: get(N.carbs),
    fat: get(N.fat),
    fiber: get(N.fiber),
    sugars: get(N.sugars),
    sodiumMg: get(N.sodium),
    satFat: get(N.satFat),
  };
}
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
const atwater = (n) => (n.protein == null || n.carbs == null || n.fat == null ? null : round(4 * n.protein + 4 * n.carbs + 9 * n.fat, 0));

// --- Medidas caseras en español ---------------------------------------------------------------------------
const UNIT_ES = [
  [/^cup\b/, "taza"],
  [/^(tbsp|tablespoon)\b/, "cucharada"],
  [/^tsp\b/, "cucharadita"],
  [/^extra large\b/, "unidad extra grande"],
  [/^large\b/, "unidad grande"],
  [/^medium\b/, "unidad mediana"],
  [/^small\b/, "unidad chica"],
  [/^extra small\b/, "unidad muy chica"],
  [/^slices?\b/, "rebanada"],
  [/^piece\b/, "trozo"],
  [/^fillet\b/, "filete"],
  [/^steak\b/, "bistec"],
  [/^leaf\b/, "hoja"],
  [/^clove\b/, "diente"],
  [/^stalk\b/, "tallo"],
  [/^can\b/, "lata"],
  [/^tortilla\b/, "tortilla"],
  [/^cookie\b/, "galleta"],
  [/^bar\b/, "barra"],
  [/^link\b/, "unidad"],
  [/^breast\b/, "pechuga"],
  [/^thigh\b/, "trutro corto"],
  [/^drumstick\b/, "trutro largo"],
  [/^wing\b/, "ala"],
  [/^fruit\b/, "unidad"],
  [/^(egg|apple|banana|orange|pear|peach|plum|kiwi|tomato|potato|carrot|onion|pepper|avocado|lemon|lime|nectarine|apricot|fig|date|prune|tangerine|mango)\b/, "unidad"],
  [/^container \((\d+) oz\)/, "envase"],
  [/^packet\b/, "sobre"],
];
const QUAL_ES = [
  [/chopped|diced|cubes|pieces/, "picado"],
  [/sliced|slices/, "en rebanadas"],
  [/shredded|grated/, "rallado"],
  [/mashed|pureed/, "molido"],
  [/halves/, "en mitades"],
];
function portionsOf(f) {
  const out = [];
  for (const p of f.foodPortions ?? []) {
    const mod = String(p.modifier ?? "").toLowerCase().trim();
    if (!p.gramWeight || /\b(oz|lb|quart|pint|nlea|cubic|yield|recipe|serving|package|bag|drink|sandwich)\b/.test(mod)) continue;
    const unit = UNIT_ES.find(([rx]) => rx.test(mod));
    if (!unit) continue;
    const qual = QUAL_ES.find(([rx]) => rx.test(mod.replace(/^\S+\s*/, "")));
    const amount = p.amount && p.amount > 0 ? p.amount : 1;
    const amountText = amount === 0.5 ? "1/2" : amount === 0.25 ? "1/4" : amount === 0.33 || amount === 0.333 ? "1/3" : String(round(amount, 2)).replace(".", ",");
    const name = `${amountText} ${unit[1]}${qual ? ` ${qual[1]}` : ""}`;
    if (out.some((o) => o.name === name)) continue;
    // Revisión C2 de porciones de EE. UU.: los formatos comerciales de allá (lata, bistec, sobre, barra, envase,
    // sándwich) no equivalen a los de Chile y se descartan; también una pieza de más de 400 g (p. ej. pechuga
    // de pavo entera). Se conservan las medidas caseras (taza de medir, cucharada, cucharadita) y las unidades.
    if (/^(lata|bistec|sobre|barra|envase|sándwich)$/.test(unit[1])) continue;
    if (!/taza|cuchar/.test(unit[1]) && p.gramWeight / amount > 400) continue;
    out.push({ name, g: round(p.gramWeight, 1), source: `USDA FDC porción ${p.id}` });
  }
  const rank = (n) => (/unidad mediana/.test(n) ? 0 : /unidad/.test(n) ? 1 : /rebanada|filete|bistec|pechuga|trutro|ala|tortilla|galleta|barra|hoja|diente/.test(n) ? 2 : /cucharada/.test(n) ? 3 : 4);
  return out.sort((a, b) => rank(a.name) - rank(b.name)).slice(0, 6);
}

/** Gramos por ml, deducidos de una medida de volumen de USDA (taza, cucharada, onza líquida). Solo para líquidos. */
function densityOf(f) {
  const ML = [[/^fl oz\b/, 29.574], [/^cup\b/, 236.59], [/^(tbsp|tablespoon)\b/, 14.787], [/^tsp\b/, 4.929]];
  for (const [rx, ml] of ML)
    for (const p of f.foodPortions ?? []) {
      const mod = String(p.modifier ?? "").toLowerCase().trim();
      if (rx.test(mod) && p.gramWeight > 0) {
        const d = p.gramWeight / ((p.amount > 0 ? p.amount : 1) * ml);
        if (d > 0.7 && d < 1.5) return { gPerMl: round(d, 3), from: `USDA FDC porción ${p.id} (${mod})` };
      }
    }
  return null;
}

// --- Selección curada -----------------------------------------------------------------------------------
const rows = fs
  .readFileSync(cat("seleccion-fdc.tsv"), "utf8")
  .split("\n")
  .filter((l) => /^\d/.test(l))
  .map((l) => {
    const [fdc, id, name, syn, category, subcategory, state] = l.split("\t");
    return { fdc: Number(fdc), id, name, synonyms: syn ? syn.split(";").map((s) => s.trim()).filter(Boolean) : [], category, subcategory, state: state.trim() };
  });

const allergenRules = JSON.parse(fs.readFileSync(cat("alergenos.json"), "utf8"));
function classify(id, category, subcategory, state) {
  const r = { contains: [], mayContain: [], info: state === "procesado" ? "completa" : "completa" };
  for (const rule of [allergenRules.por_categoria[category], allergenRules.por_subcategoria[subcategory], allergenRules.por_id[id]]) {
    if (!rule || typeof rule !== "object") continue;
    if (rule.contiene) r.contains = [...rule.contiene];
    if (rule.puede_contener) r.mayContain = [...rule.puede_contener];
    if (rule.info) r.info = rule.info;
  }
  r.mayContain = r.mayContain.filter((a) => !r.contains.includes(a));
  return r;
}

const problems = [];
const foods = [];
const seen = new Set();
for (const row of rows) {
  const f = byFdc.get(row.fdc);
  if (!f) {
    problems.push(`FDC ${row.fdc} (${row.id}) no está en el archivo`);
    continue;
  }
  if (seen.has(row.id)) problems.push(`id repetido: ${row.id}`);
  seen.add(row.id);
  const n = nutrientsOf(f);
  const missing = ["kcal", "protein", "carbs", "fat"].filter((k) => n[k] == null);
  const cls = classify(row.id, row.category, row.subcategory, row.state);
  foods.push({
    id: row.id,
    name: row.name,
    sourceName: f.description,
    synonyms: row.synonyms,
    category: row.category,
    subcategory: row.subcategory,
    state: row.state,
    basis: row.category === "bebidas" || /^(leche|jugo|aceite|vinagre|nectar|bebida|agua|cafe|te(?:_|$)|cerveza|vino|destilado|caldo|salsa_soya|jarabe)/.test(row.id) && row.category !== "lacteos" ? "ml" : "g",
    per100: n,
    kcalSource: n.kcal == null ? "atwater" : "declarada",
    kcalAtwater: atwater(n),
    portions: portionsOf(f),
    ingredients: null,
    allergens: cls,
    source: { name: "USDA FoodData Central", dataset: f.dataType, fdcId: f.fdcId, ndb: f.ndbNumber ?? null, published: f.publicationDate ?? null, category: f.foodCategory?.description ?? null, license: "CC0 1.0" },
    verification: missing.length ? "incompleto" : "fuente_oficial",
    planningOk: missing.length === 0,
    updatedAt: BUILT_AT,
  });
}
// Todo se guarda por 100 g (así publica USDA). Los líquidos se pueden registrar en ml: se convierten a gramos con
// la densidad que se deduce de una medida de volumen de USDA. Sin esa medida, el líquido se registra en gramos.
for (const f of foods) if (f.category === "lacteos" && /^(leche|bebida|crema)/.test(f.id)) f.basis = "ml";
for (const f of foods) {
  if (f.basis !== "ml") continue;
  const d = densityOf(byFdc.get(f.source.fdcId));
  if (d) f.density = d;
  else f.basis = "g";
}

// --- Recetas de referencia --------------------------------------------------------------------------------
const recipes = JSON.parse(fs.readFileSync(cat("recetas-cl.json"), "utf8")).recetas;
const byId = new Map(foods.map((f) => [f.id, f]));
const NUTS = ["kcal", "protein", "carbs", "fat", "fiber", "sugars", "sodiumMg", "satFat"];
const pending = [...recipes];
let guard = 0;
while (pending.length && guard++ < 50) {
  for (let i = 0; i < pending.length; i++) {
    const r = pending[i];
    if (!r.ingredientes.every((g) => byId.has(g.id))) continue;
    pending.splice(i--, 1);
    const totalIn = r.ingredientes.reduce((s, g) => s + g.g, 0);
    const yieldG = r.rendimiento_g ?? totalIn;
    const per100 = {};
    for (const k of NUTS) {
      let sum = 0;
      let known = true;
      for (const g of r.ingredientes) {
        const v = byId.get(g.id).per100[k];
        if (v == null) known = false;
        else sum += (v * g.g) / 100;
      }
      per100[k] = known ? round((sum * 100) / yieldG, k === "sodiumMg" ? 0 : 1) : null;
    }
    const contains = new Set();
    const may = new Set();
    let info = "completa";
    for (const g of r.ingredientes) {
      const a = byId.get(g.id).allergens;
      a.contains.forEach((x) => contains.add(x));
      a.mayContain.forEach((x) => may.add(x));
      if (a.info === "incompleta") info = "incompleta";
    }
    const extra = allergenRules.por_id[r.id];
    if (extra && typeof extra === "object") {
      (extra.contiene ?? []).forEach((x) => contains.add(x));
      (extra.puede_contener ?? []).forEach((x) => may.add(x));
      if (extra.info) info = extra.info;
    }
    const food = {
      id: r.id,
      name: r.nombre,
      sourceName: null,
      synonyms: r.sinonimos ?? [],
      category: r.categoria ?? "preparaciones",
      subcategory: r.subcategoria ?? "preparaciones chilenas",
      state: "preparacion",
      basis: "g",
      per100,
      kcalSource: "receta",
      kcalAtwater: atwater(per100),
      portions: [{ name: r.porcion.nombre, g: r.porcion.g, source: "Receta de referencia eat4fun" }],
      ingredients: r.ingredientes.map((g) => ({ id: g.id, name: byId.get(g.id).name, g: g.g })),
      yieldG,
      assumptions: r.supuestos,
      allergens: { contains: [...contains], mayContain: [...may].filter((x) => !contains.has(x)), info },
      source: { name: "Receta de referencia eat4fun", dataset: "receta", fdcId: null, ndb: null, published: BUILT_AT, category: null, license: "propia" },
      verification: "receta_referencia",
      planningOk: per100.kcal != null && per100.protein != null && per100.carbs != null && per100.fat != null,
      updatedAt: BUILT_AT,
    };
    if (byId.has(food.id)) problems.push(`receta con id ya usado: ${food.id}`);
    foods.push(food);
    byId.set(food.id, food);
  }
}
for (const r of pending) problems.push(`receta ${r.id}: ingredientes que no existen: ${r.ingredientes.filter((g) => !byId.has(g.id)).map((g) => g.id).join(", ")}`);

// Valor de demostración que todavía usa la minuta (gel deportivo): sin fuente verificada, fuera del buscador.
foods.push({
  id: "gel",
  name: "Gel de carbohidratos (demostración)",
  sourceName: null,
  synonyms: [],
  category: "otros",
  subcategory: "deporte",
  state: "procesado",
  basis: "g",
  per100: { kcal: 250, protein: 0, carbs: 62.5, fat: 0, fiber: null, sugars: null, sodiumMg: null, satFat: null },
  kcalSource: "declarada",
  kcalAtwater: 250,
  portions: [{ name: "1 sobre", g: 40, source: "demostración" }],
  ingredients: null,
  allergens: { contains: [], mayContain: ["soya", "lacteos"], info: "incompleta" },
  source: { name: "Valor de demostración sin fuente verificada", dataset: "demostracion", fdcId: null, ndb: null, published: null, category: null, license: "propia" },
  verification: "demostracion",
  planningOk: true,
  hidden: true,
  updatedAt: BUILT_AT,
});

// Sinónimos únicos: no repetir el nombre ni dejar dos alimentos con el mismo nombre visible.
const names = new Map();
for (const f of foods) {
  const key = f.name.toLowerCase();
  if (names.has(key)) problems.push(`nombre repetido: ${f.name} (${names.get(key)} y ${f.id})`);
  names.set(key, f.id);
}

if (problems.length) {
  console.error("Problemas:\n- " + problems.join("\n- "));
  process.exit(1);
}

foods.sort((a, b) => a.id.localeCompare(b.id));
const contentHash = crypto.createHash("sha256").update(JSON.stringify(foods)).digest("hex").slice(0, 16);
const out = {
  version: `${BUILT_AT}-${contentHash}`,
  builtAt: BUILT_AT,
  sources: [
    {
      name: "USDA FoodData Central — SR Legacy",
      file: path.basename(SR_PATH),
      sha256: srSha,
      url: "https://fdc.nal.usda.gov/download-datasets/",
      license: "CC0 1.0 (dominio público). Cita: U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, 2019. fdc.nal.usda.gov.",
    },
  ],
  counts: {
    total: foods.length,
    usda: foods.filter((f) => f.source.fdcId).length,
    recetas: foods.filter((f) => f.verification === "receta_referencia").length,
    demostracion: foods.filter((f) => f.verification === "demostracion").length,
  },
  foods,
};
fs.writeFileSync(cat("catalogo.json"), JSON.stringify(out, null, 1) + "\n");

// Índice liviano para el teléfono: sin nutrientes (los calcula el servidor), con etiquetas para las restricciones.
const index = foods.map((f) => [f.id, f.name, f.category, f.subcategory, f.allergens.contains, f.allergens.mayContain, f.allergens.info === "completa" ? 1 : 0, f.synonyms, f.hidden ? 1 : 0, f.ingredients ? f.ingredients.map((g) => g.id) : []]);
fs.writeFileSync(
  path.join(root, "src/lib/catalog-index.generated.ts"),
  `// GENERADO por scripts/catalog-build.mjs (catálogo ${out.version}). No editar a mano.\n` +
    `// [id, nombre, categoría, subcategoría, contiene, puede contener, info completa (1/0), sinónimos, oculto (1/0), ingredientes]\n` +
    `export type CatalogIndexRow = [string, string, string, string, string[], string[], 0 | 1, string[], 0 | 1, string[]];\n` +
    `export const CATALOG_VERSION = ${JSON.stringify(out.version)};\n` +
    `export const CATALOG_INDEX: CatalogIndexRow[] = ${JSON.stringify(index)};\n`,
);

// Alimentos que usa la minuta de ejemplo (src/mocks/plan.ts): sus valores salen del catálogo, no de una tabla aparte.
const PLAN_IDS = ["avena", "leche", "platano", "nueces", "pollo", "arroz", "ensalada", "palta", "aceite", "marraqueta", "huevo", "yogur", "salmon", "quinoa", "papa", "brocoli", "porotos", "lentejas", "carne", "pan_integral", "pavo", "queso", "manzana", "fideos", "salsa_tomate", "bebida_isotonica", "gel"];
const plan = {};
for (const id of PLAN_IDS) {
  const f = byId.get(id) ?? foods.find((x) => x.id === id);
  if (!f) throw new Error(`Falta ${id} para la minuta`);
  const portion = f.portions[0]?.g ?? null;
  plan[id] = { id, name: f.name, per100: { kcal: Math.round(f.per100.kcal), protein: f.per100.protein, carbs: f.per100.carbs, fat: f.per100.fat }, unit: f.basis, source: f.source.fdcId ? `USDA FDC ${f.source.fdcId}` : f.source.name, portion };
}
fs.writeFileSync(
  path.join(root, "src/lib/plan-foods.generated.ts"),
  `// GENERADO por scripts/catalog-build.mjs (catálogo ${out.version}). No editar a mano.\n` +
    `export const PLAN_FOODS = ${JSON.stringify(plan, null, 1)} as const;\n`,
);

console.log(`Catálogo ${out.version}: ${out.counts.total} alimentos (${out.counts.usda} USDA, ${out.counts.recetas} recetas, ${out.counts.demostracion} de demostración).`);
const incomplete = foods.filter((f) => !f.planningOk).map((f) => f.id);
if (incomplete.length) console.log(`Sin datos suficientes para planificar: ${incomplete.join(", ")}`);
