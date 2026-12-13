// Motor determinista de restricciones alimentarias (SEG-01, P0-4). No depende de la IA: el plan, las
// alternativas, la lista de compras y las propuestas del asistente pasan por aquí antes de mostrarse.
//
// Tres niveles, de más a menos estricto:
//  - bloqueado por alergia (estricto): se excluye el alimento que CONTIENE el alérgeno y también el que PUEDE
//    contenerlo (productos elaborados sin ficha de ingredientes verificada). Nunca se afirma que algo es seguro.
//  - bloqueado por restricción o patrón (vegano, vegetariano, sin lactosa, celíaco, sin cerdo): se excluye lo que
//    lo contiene (celíaco cuenta como estricto: también lo que puede contener gluten).
//  - evitado por gusto (“no me gusta”): se intenta no proponerlo, pero no es una restricción de seguridad.
// Registrar lo que la persona realmente comió siempre se permite (esto solo filtra recomendaciones).
//
// BORRADOR hasta la revisión nutricional profesional: las etiquetas salen de la clasificación por tipo de alimento
// (db/catalog/alergenos.json) y no garantizan ausencia de trazas ni de contaminación cruzada.
import { CATALOG_INDEX } from "@/lib/catalog-index.generated";

export type Allergen =
  | "gluten" | "lacteos" | "huevo" | "frutos_secos" | "mani" | "pescado" | "mariscos" | "soya" | "sesamo" | "mostaza" | "apio";
export type FoodTag = Allergen | "carne" | "carne_roja" | "ave" | "cerdo" | "origen_animal" | "alcohol";

type FoodInfo = {
  /** Nombre que ve la persona. */
  name: string;
  category: string;
  /** Lo que el alimento contiene. */
  tags: FoodTag[];
  /** Alérgenos que un producto elaborado puede contener (receta o fábrica sin verificar). */
  mayContain?: Allergen[];
  /** false = producto elaborado cuya lista de ingredientes puede variar: con alergias se advierte revisar la etiqueta. */
  complete: boolean;
  /** Otros nombres con que la persona puede escribirlo (sin tildes, en minúsculas). */
  synonyms: string[];
  /** Ingredientes (recetas de referencia): si uno está bloqueado, la receta también. */
  ingredients: string[];
};

/**
 * Etiquetas de todo el catálogo (fase C1), generadas desde db/catalog (USDA + recetas + clasificación de
 * alérgenos). Un alimento sin ficha no se ofrece a quien tiene alergias o restricciones.
 */
export const FOOD_INFO: Record<string, FoodInfo> = Object.fromEntries(
  CATALOG_INDEX.map(([id, name, category, , contains, may, complete, synonyms, , ingredients]) => [
    id,
    {
      name,
      category,
      tags: contains as FoodTag[],
      mayContain: may as Allergen[],
      complete: complete === 1,
      synonyms: [...new Set([normalize(name), ...synonyms.map(normalize)])],
      ingredients: ingredients ?? [],
    },
  ]),
);

export const ALLERGEN_LABEL: Record<Allergen, string> = {
  gluten: "gluten",
  lacteos: "lácteos",
  huevo: "huevo",
  frutos_secos: "frutos secos",
  mani: "maní",
  pescado: "pescado",
  mariscos: "mariscos",
  soya: "soya",
  sesamo: "sésamo",
  mostaza: "mostaza",
  apio: "apio",
};

/** Palabras (inicio de palabra, sin tildes) que la persona puede escribir para cada alérgeno. */
const ALLERGEN_WORDS: Record<Allergen, string[]> = {
  gluten: ["gluten", "trigo", "celiac", "harina", "cebada", "centeno"],
  lacteos: ["lact", "leche", "queso", "quesillo", "yogur", "yogurt", "mantequilla", "crema", "caseina"],
  huevo: ["huevo", "clara de huevo", "yema"],
  frutos_secos: ["fruto seco", "frutos secos", "nuez", "nueces", "almendra", "avellana", "castana", "pistacho", "anacardo", "pecana", "caju"],
  mani: ["mani", "cacahuate", "cacahuete"],
  pescado: ["pescado", "salmon", "atun", "merluza", "jurel", "reineta", "congrio", "sardina"],
  mariscos: ["marisco", "camaron", "crustaceo", "molusco", "choro", "almeja", "jaiba", "ostion", "langost", "calamar", "pulpo"],
  soya: ["soya", "soja"],
  sesamo: ["sesamo", "ajonjoli"],
  mostaza: ["mostaza"],
  apio: ["apio"],
};

/** Restricciones que se eligen con un toque en la anamnesis. */
export const RESTRICTION_RULES: Record<string, { tags: FoodTag[]; strict: boolean; label: string }> = {
  Vegetariano: { tags: ["carne", "pescado", "mariscos"], strict: false, label: "vegetariano" },
  Vegano: { tags: ["origen_animal", "lacteos", "huevo", "pescado", "mariscos", "carne"], strict: false, label: "vegano" },
  "Sin lactosa": { tags: ["lacteos"], strict: false, label: "sin lactosa" },
  Celíaco: { tags: ["gluten"], strict: true, label: "sin gluten" },
  "Sin cerdo": { tags: ["cerdo"], strict: false, label: "sin cerdo" },
};

const NONE = /^(ninguna?s?|no|nada|no tengo|sin alergias?|ningun[ao]? conocid[ao]s?|-+|n\/a|na)$/;

export function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const hasWord = (text: string, word: string) => new RegExp(`(^|[^a-z])${word.replace(/ /g, "\\s+")}`).test(text);

/** Separa un texto libre («maní, mariscos y kiwi») en términos. */
export function splitTerms(text: string): string[] {
  return normalize(text ?? "")
    .split(/[,;\n/]|\s+y\s+|\s+e\s+|\s+o\s+/)
    .map((t) =>
      t
        .replace(/^(alergia|alergic[ao]|intolerancia|intolerante)\s+(a|al)\s+/, "")
        .replace(/^(el|la|los|las|un|una)\s+/, "")
        .trim(),
    )
    .filter((t) => t && !NONE.test(t));
}

export type TermMatch = { term: string; allergens: Allergen[]; foods: string[] };

/** Interpreta un término: qué alérgenos y qué alimentos del catálogo nombra. */
export function matchTerm(term: string): TermMatch {
  const t = normalize(term);
  const allergens = (Object.keys(ALLERGEN_WORDS) as Allergen[]).filter((a) => ALLERGEN_WORDS[a].some((w) => hasWord(t, w)));
  const foods = Object.keys(FOOD_INFO).filter((id) => FOOD_INFO[id].synonyms.some((w) => hasWord(t, w)));
  return { term: t, allergens, foods };
}

export type FoodRules = {
  /** Alimento → motivo. Nunca se recomienda. */
  blocked: Record<string, string>;
  /** Alimento → motivo. Se intenta no recomendar (gusto personal). */
  avoided: Record<string, string>;
  /** Alimentos elaborados sin ficha completa: con alergias, se recomienda revisar la etiqueta (nunca «es seguro»). */
  warnings: Record<string, string>;
  /** Alimentos que le encantan o quiere mantener (para proponerlos más seguido). */
  liked: Record<string, string>;
  /** Términos de alergia que no reconocemos: no podemos asegurar que el plan los excluya. */
  unrecognized: string[];
  /** Resumen sin diagnósticos, apto para mostrar o dar como contexto al asistente. */
  summary: string[];
};

export const NO_RULES: FoodRules = { blocked: {}, avoided: {}, warnings: {}, liked: {}, unrecognized: [], summary: [] };

export type RestrictionInput = { restrictions?: string[]; allergies?: string; dislikes?: string };

/** Tipos de preferencia que la persona marca en el selector (fase C1). */
export const PREF_KINDS = ["alergia", "intolerancia", "no_consumo", "no_gusta", "encanta", "mantener", "patron"] as const;
export type PrefKind = (typeof PREF_KINDS)[number];
export const PREF_ITEM_TYPES = ["alimento", "alergeno", "categoria", "patron", "texto", "ninguno"] as const;
export type PrefItemType = (typeof PREF_ITEM_TYPES)[number];
export type FoodPreference = { kind: PrefKind; itemType: PrefItemType; itemId: string; label?: string | null };

/** Patrones alimentarios (además de los de la anamnesis). «Como de todo» se guarda como patrón 'ninguno'. */
export const PATTERNS: Record<string, { tags: FoodTag[]; label: string }> = {
  vegetariano: { tags: ["carne", "pescado", "mariscos"], label: "vegetariano" },
  vegano: { tags: ["origen_animal", "lacteos", "huevo", "pescado", "mariscos", "carne"], label: "vegano" },
  pescetariano: { tags: ["carne"], label: "pescetariano" },
  sin_carne_roja: { tags: ["carne_roja"], label: "sin carne roja" },
  sin_cerdo: { tags: ["cerdo"], label: "sin cerdo" },
  sin_alcohol: { tags: ["alcohol"], label: "sin alcohol" },
};

/** Ids de alimentos que tienen una etiqueta o pertenecen a una categoría. */
const foodsWithTag = (tag: string) => Object.keys(FOOD_INFO).filter((id) => FOOD_INFO[id].tags.includes(tag as FoodTag));
const isAllergen = (x: string): x is Allergen => x in ALLERGEN_LABEL;

/**
 * Reglas de alimentos a partir del perfil y de las preferencias del selector. Función pura: la usan el teléfono y
 * el servidor. Niveles: alergia (estricta: también «puede contener»), intolerancia y «no consumo» (lo que lo
 * contiene), «no me gusta» (se evita si hay opción). Una receta queda bloqueada si uno de sus ingredientes lo está.
 */
export function rulesFor(p: RestrictionInput | null | undefined, prefs: FoodPreference[] = []): FoodRules {
  if (!p && !prefs.length) return NO_RULES;
  const blocked: Record<string, string> = {};
  const avoided: Record<string, string> = {};
  const warnings: Record<string, string> = {};
  const liked: Record<string, string> = {};
  const unrecognized: string[] = [];
  const summary: string[] = [];
  const block = (id: string, why: string) => {
    if (FOOD_INFO[id] || id.startsWith("custom:")) blocked[id] ??= why;
  };

  const strictAllergens = new Set<Allergen>();
  const containsBlocks: { tags: FoodTag[]; why: string }[] = [];

  for (const r of p?.restrictions ?? []) {
    const rule = RESTRICTION_RULES[r];
    if (!rule) continue;
    summary.push(rule.label);
    if (rule.strict) for (const t of rule.tags) strictAllergens.add(t as Allergen);
    else containsBlocks.push({ tags: rule.tags, why: rule.label });
  }

  const allergyTerm = (term: string) => {
    const m = matchTerm(term);
    if (!m.allergens.length && !m.foods.length) {
      unrecognized.push(term);
      return;
    }
    for (const a of m.allergens) strictAllergens.add(a);
    // Alergia a un alimento puntual (p. ej. palta, plátano): se bloquea ese alimento.
    for (const id of m.foods) if (!m.allergens.length) block(id, `alergia: ${term}`);
    summary.push(`sin ${term}`);
  };
  for (const term of splitTerms(p?.allergies ?? "")) allergyTerm(term);

  const dislikeIds: [string, string][] = [];
  const dislikeTerm = (term: string) => {
    const m = matchTerm(term);
    for (const id of m.foods) dislikeIds.push([id, `no te gusta: ${term}`]);
    for (const a of m.allergens) for (const id of foodsWithTag(a)) dislikeIds.push([id, `no te gusta: ${term}`]);
  };
  for (const term of splitTerms(p?.dislikes ?? "")) dislikeTerm(term);

  for (const pr of prefs) {
    const label = pr.label || FOOD_INFO[pr.itemId]?.name || pr.itemId;
    if (pr.itemType === "ninguno") continue;
    if (pr.kind === "patron" || pr.itemType === "patron") {
      const pat = PATTERNS[pr.itemId];
      if (pat) {
        containsBlocks.push({ tags: pat.tags, why: pat.label });
        summary.push(pat.label);
      }
      continue;
    }
    if (pr.kind === "alergia") {
      if (pr.itemType === "alergeno" && isAllergen(pr.itemId)) {
        strictAllergens.add(pr.itemId);
        summary.push(`alergia: ${ALLERGEN_LABEL[pr.itemId]}`);
      } else if (pr.itemType === "alimento") {
        block(pr.itemId, `alergia: ${label}`);
        summary.push(`alergia: ${label}`);
      } else if (pr.itemType === "categoria") {
        for (const id of Object.keys(FOOD_INFO)) if (FOOD_INFO[id].category === pr.itemId) block(id, `alergia: ${label}`);
        summary.push(`alergia: ${label}`);
      } else if (pr.itemType === "texto") allergyTerm(normalize(pr.itemId));
    } else if (pr.kind === "intolerancia" || pr.kind === "no_consumo") {
      const why = pr.kind === "intolerancia" ? `no toleras: ${label}` : `no consumes: ${label}`;
      if (pr.itemType === "alergeno" && isAllergen(pr.itemId)) containsBlocks.push({ tags: [pr.itemId], why: pr.kind === "intolerancia" ? `no toleras: ${ALLERGEN_LABEL[pr.itemId]}` : `no consumes: ${ALLERGEN_LABEL[pr.itemId]}` });
      else if (pr.itemType === "alimento") block(pr.itemId, why);
      else if (pr.itemType === "categoria") {
        for (const id of Object.keys(FOOD_INFO)) if (FOOD_INFO[id].category === pr.itemId) block(id, why);
      } else if (pr.itemType === "texto") {
        const m = matchTerm(pr.itemId);
        if (!m.allergens.length && !m.foods.length) unrecognized.push(normalize(pr.itemId));
        for (const id of m.foods) block(id, why);
        if (m.allergens.length) containsBlocks.push({ tags: m.allergens, why });
      }
      summary.push(pr.kind === "intolerancia" ? `no tolera: ${label}` : `no consume: ${label}`);
    } else if (pr.kind === "no_gusta") {
      if (pr.itemType === "alimento") dislikeIds.push([pr.itemId, `no te gusta: ${label}`]);
      else if (pr.itemType === "categoria") {
        for (const id of Object.keys(FOOD_INFO)) if (FOOD_INFO[id].category === pr.itemId) dislikeIds.push([id, `no te gusta: ${label}`]);
      } else if (pr.itemType === "alergeno" && isAllergen(pr.itemId)) {
        for (const id of foodsWithTag(pr.itemId)) dislikeIds.push([id, `no te gusta: ${label}`]);
      } else if (pr.itemType === "texto") dislikeTerm(pr.itemId);
    } else if (pr.kind === "encanta" || pr.kind === "mantener") {
      if (pr.itemType === "alimento" && FOOD_INFO[pr.itemId]) liked[pr.itemId] ??= pr.kind === "encanta" ? "te encanta" : "quieres mantenerlo";
    }
  }

  for (const [id, info] of Object.entries(FOOD_INFO)) {
    for (const a of strictAllergens)
      if (info.tags.includes(a) || info.mayContain?.includes(a))
        block(id, info.tags.includes(a) ? `contiene ${ALLERGEN_LABEL[a]}` : `puede contener ${ALLERGEN_LABEL[a]}`);
    for (const b of containsBlocks) if (b.tags.some((t) => info.tags.includes(t))) block(id, b.why);
  }
  // Recetas: un ingrediente bloqueado bloquea la preparación (p. ej. alergia a la palta → completo italiano).
  for (let pass = 0; pass < 3; pass++)
    for (const [id, info] of Object.entries(FOOD_INFO))
      if (!blocked[id]) {
        const bad = info.ingredients.find((g) => blocked[g]);
        if (bad) block(id, `lleva ${FOOD_INFO[bad]?.name.toLowerCase() ?? bad}: ${blocked[bad]}`);
      }
  if (strictAllergens.size)
    for (const [id, info] of Object.entries(FOOD_INFO))
      if (!blocked[id] && !info.complete) warnings[id] = "Producto elaborado: revisa la etiqueta, la receta o la fábrica pueden cambiar.";

  for (const [id, why] of dislikeIds) if (!blocked[id]) avoided[id] ??= why;
  for (const id of Object.keys(liked)) if (blocked[id]) delete liked[id];

  return { blocked, avoided, warnings, liked, unrecognized: [...new Set(unrecognized)], summary: [...new Set(summary)] };
}

export const isBlocked = (foodId: string, r: FoodRules) => !!r.blocked[foodId] || (!FOOD_INFO[foodId] && hasStrictRules(r));
/** Sin ficha de etiquetas no se puede asegurar nada: con alergias o restricciones, un alimento desconocido no se recomienda. */
const hasStrictRules = (r: FoodRules) => Object.keys(r.blocked).length > 0;

/**
 * Se puede RECOMENDAR (minuta, alternativas, equivalencias): no está bloqueado y, si hay alergias declaradas, su
 * información de alérgenos está completa. Un alimento elaborado sin ficha completa se puede registrar (con aviso),
 * pero nunca se propone (corrección C1 → C2).
 */
export const isRecommendable = (foodId: string, r: FoodRules) => !isBlocked(foodId, r) && !r.warnings[foodId];

export function itemsProblem(items: { foodId: string }[], r: FoodRules) {
  const blocked = items.filter((i) => isBlocked(i.foodId, r)).map((i) => i.foodId);
  const avoided = items.filter((i) => !isBlocked(i.foodId, r) && r.avoided[i.foodId]).map((i) => i.foodId);
  return { blocked, avoided, ok: blocked.length === 0 };
}

type MealLike = { title: string; items: { foodId: string; grams: number }[]; note?: string };

/**
 * Elige una versión compatible de una comida: la original si sirve; si no, la primera alternativa sin nada
 * bloqueado (preferentemente sin lo que no le gusta); si ninguna sirve, la original sin los ingredientes
 * bloqueados; si no queda nada, null (la pantalla avisa que no hay alternativa compatible).
 */
export function compatibleMeal<T extends MealLike>(
  meal: T,
  alternatives: MealLike[],
  r: FoodRules,
  nameOf: (foodId: string) => string = (id) => FOOD_INFO[id]?.synonyms[0] ?? id,
): (T & { adapted?: boolean }) | null {
  if (!Object.keys(r.blocked).length && !Object.keys(r.avoided).length && !Object.keys(r.warnings).length) return meal;
  const all = [meal, ...alternatives];
  const recommendable = (m: MealLike) => m.items.every((i) => !r.warnings[i.foodId]);
  const clean = all.find((m) => m.items.length && itemsProblem(m.items, r).ok && recommendable(m) && !itemsProblem(m.items, r).avoided.length);
  const safe = clean ?? all.find((m) => m.items.length && itemsProblem(m.items, r).ok && recommendable(m));
  if (safe === meal) return meal;
  if (safe) return { ...meal, title: safe.title, items: safe.items, note: "Adaptada a tus restricciones.", adapted: true };
  const left = meal.items.filter((i) => isRecommendable(i.foodId, r));
  if (!left.length) return null;
  const removed = [...new Set(meal.items.filter((i) => !isRecommendable(i.foodId, r)).map((i) => FOOD_INFO[i.foodId]?.synonyms[0] ?? i.foodId))];
  const without = `sin ${removed.join(", ")}`;
  // El nombre sale de lo que queda: no se muestra un plato que nombra lo que se sacó.
  const names = [...new Set(left.map((i) => nameOf(i.foodId)))].map((n, i) => (i ? n.toLowerCase() : n));
  const title = names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}` : names[0];
  return { ...meal, items: left, title, note: `Adaptada a tus restricciones (${without}).`, adapted: true };
}
