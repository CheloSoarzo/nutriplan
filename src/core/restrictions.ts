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
// BORRADOR hasta la revisión nutricional profesional: las etiquetas del catálogo de demostración son generales
// y no garantizan ausencia de contaminación cruzada.

export type Allergen = "gluten" | "lacteos" | "huevo" | "frutos_secos" | "mani" | "pescado" | "mariscos" | "soya" | "sesamo";
export type FoodTag = Allergen | "carne" | "carne_roja" | "ave" | "cerdo" | "origen_animal";

type FoodInfo = {
  /** Lo que el alimento contiene. */
  tags: FoodTag[];
  /** Alérgenos que un producto elaborado puede contener (receta o fábrica sin verificar). */
  mayContain?: Allergen[];
  /** Otros nombres con que la persona puede escribirlo (sin tildes, en minúsculas). */
  synonyms: string[];
};

/** Etiquetas del catálogo actual (27 alimentos de demostración). Un alimento sin etiqueta no se ofrece a alérgicos. */
export const FOOD_INFO: Record<string, FoodInfo> = {
  avena: { tags: ["gluten"], synonyms: ["avena"] },
  leche: { tags: ["lacteos", "origen_animal"], synonyms: ["leche"] },
  platano: { tags: [], synonyms: ["platano", "banana", "banano"] },
  nueces: { tags: ["frutos_secos"], synonyms: ["nuez", "nueces"] },
  pollo: { tags: ["carne", "ave", "origen_animal"], synonyms: ["pollo", "pechuga"] },
  arroz: { tags: [], synonyms: ["arroz"] },
  ensalada: { tags: [], synonyms: ["tomate", "cebolla", "ensalada chilena"] },
  palta: { tags: [], synonyms: ["palta", "aguacate"] },
  aceite: { tags: [], synonyms: ["aceite", "aceite de oliva", "oliva"] },
  marraqueta: { tags: ["gluten"], mayContain: ["soya", "sesamo"], synonyms: ["marraqueta", "pan batido", "pan frances"] },
  huevo: { tags: ["huevo", "origen_animal"], synonyms: ["huevo", "huevos"] },
  yogur: { tags: ["lacteos", "origen_animal"], synonyms: ["yogur", "yogurt", "yoghurt"] },
  salmon: { tags: ["pescado", "origen_animal"], synonyms: ["salmon"] },
  quinoa: { tags: [], synonyms: ["quinoa", "quinua"] },
  papa: { tags: [], synonyms: ["papa", "papas", "patata"] },
  brocoli: { tags: [], synonyms: ["brocoli"] },
  // “Riendas” son tallarines: contienen gluten y pueden llevar huevo.
  porotos: { tags: ["gluten"], mayContain: ["huevo"], synonyms: ["porotos", "frijoles", "porotos con riendas"] },
  lentejas: { tags: [], synonyms: ["lentejas", "lenteja"] },
  carne: { tags: ["carne", "carne_roja", "origen_animal"], synonyms: ["carne", "vacuno", "posta", "res", "carne roja"] },
  pan_integral: { tags: ["gluten"], mayContain: ["soya", "sesamo", "lacteos", "huevo", "frutos_secos"], synonyms: ["pan integral"] },
  pavo: { tags: ["carne", "ave", "origen_animal"], mayContain: ["lacteos", "soya", "gluten"], synonyms: ["pavo", "jamon de pavo", "jamon"] },
  queso: { tags: ["lacteos", "origen_animal"], synonyms: ["quesillo", "queso"] },
  manzana: { tags: [], synonyms: ["manzana"] },
  fideos: { tags: ["gluten"], mayContain: ["huevo"], synonyms: ["fideos", "pasta", "pastas", "tallarines"] },
  salsa_tomate: { tags: [], synonyms: ["salsa de tomate", "tomate"] },
  bebida_isotonica: { tags: [], mayContain: [], synonyms: ["bebida isotonica", "isotonica"] },
  gel: { tags: [], mayContain: ["soya", "lacteos"], synonyms: ["gel", "gel de carbohidratos"] },
};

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

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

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
  /** Términos de alergia que no reconocemos: no podemos asegurar que el plan los excluya. */
  unrecognized: string[];
  /** Resumen sin diagnósticos, apto para mostrar o dar como contexto al asistente. */
  summary: string[];
};

export const NO_RULES: FoodRules = { blocked: {}, avoided: {}, unrecognized: [], summary: [] };

export type RestrictionInput = { restrictions?: string[]; allergies?: string; dislikes?: string };

/** Reglas de alimentos a partir del perfil. Función pura: la usan el teléfono y el servidor. */
export function rulesFor(p: RestrictionInput | null | undefined): FoodRules {
  if (!p) return NO_RULES;
  const blocked: Record<string, string> = {};
  const avoided: Record<string, string> = {};
  const unrecognized: string[] = [];
  const summary: string[] = [];
  const block = (id: string, why: string) => {
    blocked[id] ??= why;
  };

  const strictAllergens = new Set<Allergen>();
  const tagBlocks: { tags: FoodTag[]; why: string }[] = [];

  for (const r of p.restrictions ?? []) {
    const rule = RESTRICTION_RULES[r];
    if (!rule) continue;
    summary.push(rule.label);
    if (rule.strict) for (const t of rule.tags) strictAllergens.add(t as Allergen);
    else tagBlocks.push({ tags: rule.tags, why: rule.label });
  }

  for (const term of splitTerms(p.allergies ?? "")) {
    const m = matchTerm(term);
    if (!m.allergens.length && !m.foods.length) {
      unrecognized.push(term);
      continue;
    }
    for (const a of m.allergens) strictAllergens.add(a);
    // Alergia a un alimento puntual (p. ej. palta, plátano): se bloquea ese alimento.
    for (const id of m.foods) if (!m.allergens.length) block(id, `alergia: ${term}`);
    summary.push(`sin ${term}`);
  }

  for (const [id, info] of Object.entries(FOOD_INFO)) {
    for (const a of strictAllergens)
      if (info.tags.includes(a) || info.mayContain?.includes(a))
        block(id, info.tags.includes(a) ? `contiene ${ALLERGEN_LABEL[a]}` : `puede contener ${ALLERGEN_LABEL[a]}`);
    for (const b of tagBlocks) if (b.tags.some((t) => info.tags.includes(t))) block(id, b.why);
  }

  for (const term of splitTerms(p.dislikes ?? "")) {
    const m = matchTerm(term);
    const ids = [...m.foods, ...Object.keys(FOOD_INFO).filter((id) => m.allergens.some((a) => FOOD_INFO[id].tags.includes(a)))];
    for (const id of ids) if (!blocked[id]) avoided[id] ??= `no te gusta: ${term}`;
  }

  return { blocked, avoided, unrecognized, summary: [...new Set(summary)] };
}

export const isBlocked = (foodId: string, r: FoodRules) => !!r.blocked[foodId] || (!FOOD_INFO[foodId] && hasStrictRules(r));
/** Sin ficha de etiquetas no se puede asegurar nada: con alergias o restricciones, un alimento desconocido no se recomienda. */
const hasStrictRules = (r: FoodRules) => Object.keys(r.blocked).length > 0;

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
  if (!Object.keys(r.blocked).length && !Object.keys(r.avoided).length) return meal;
  const all = [meal, ...alternatives];
  const clean = all.find((m) => m.items.length && itemsProblem(m.items, r).ok && !itemsProblem(m.items, r).avoided.length);
  const safe = clean ?? all.find((m) => m.items.length && itemsProblem(m.items, r).ok);
  if (safe === meal) return meal;
  if (safe) return { ...meal, title: safe.title, items: safe.items, note: "Adaptada a tus restricciones.", adapted: true };
  const left = meal.items.filter((i) => !isBlocked(i.foodId, r));
  if (!left.length) return null;
  const removed = [...new Set(meal.items.filter((i) => isBlocked(i.foodId, r)).map((i) => FOOD_INFO[i.foodId]?.synonyms[0] ?? i.foodId))];
  const without = `sin ${removed.join(", ")}`;
  // El nombre sale de lo que queda: no se muestra un plato que nombra lo que se sacó.
  const names = [...new Set(left.map((i) => nameOf(i.foodId)))].map((n, i) => (i ? n.toLowerCase() : n));
  const title = names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}` : names[0];
  return { ...meal, items: left, title, note: `Adaptada a tus restricciones (${without}).`, adapted: true };
}
