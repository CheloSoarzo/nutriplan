// Preferencias alimentarias del selector (fase C1): alergias, intolerancias, lo que no consume por decisión, lo que no
// le gusta, lo que le encanta o quiere mantener y patrones. Identificadores normalizados (alimento del catálogo,
// alérgeno, categoría, patrón) o texto propio. Se guardan completas (reemplazo) con control de versión.
// Una alergia nunca se trata como gusto: el motor de reglas (core/restrictions) la aplica de forma estricta.
import type { PoolClient } from "pg";
import {
  ALLERGEN_LABEL,
  FOOD_INFO,
  PATTERNS,
  PREF_ITEM_TYPES,
  PREF_KINDS,
  type FoodPreference,
  type PrefItemType,
  type PrefKind,
} from "@/core/restrictions";
import { asUser } from "./db";

export const PREF_CATEGORIES = [
  "carnes", "pescados_mariscos", "huevos", "lacteos", "verduras", "frutas", "legumbres", "cereales", "panes",
  "frutos_secos", "semillas", "condimentos", "bebidas", "preparaciones", "otros",
] as const;

/** Declaraciones explícitas («No tengo alergias conocidas»…): item_type 'ninguno' con el tipo que declara. */
export const DECLARATION_KINDS: PrefKind[] = ["alergia", "intolerancia", "encanta", "patron"];
const MAX_ITEMS = 200;

export type Preferences = { items: FoodPreference[]; version: number; updatedAt: string | null };

/** Valida y normaliza la lista que envía el teléfono. Nada fuera de la lista conocida llega a la base. */
export function parsePreferences(v: unknown): { items: FoodPreference[] } | { problem: string } {
  if (!Array.isArray(v)) return { problem: "Datos no válidos." };
  if (v.length > MAX_ITEMS) return { problem: `Máximo ${MAX_ITEMS} elementos.` };
  const out = new Map<string, FoodPreference>();
  for (const raw of v) {
    if (!raw || typeof raw !== "object") return { problem: "Datos no válidos." };
    const x = raw as Record<string, unknown>;
    const kind = x.kind as PrefKind;
    const itemType = x.itemType as PrefItemType;
    if (!PREF_KINDS.includes(kind) || !PREF_ITEM_TYPES.includes(itemType)) return { problem: "Tipo de preferencia no válido." };
    let itemId = typeof x.itemId === "string" ? x.itemId.trim() : "";
    let label: string | null = typeof x.label === "string" && x.label.trim() ? x.label.trim().slice(0, 80) : null;
    switch (itemType) {
      case "alimento":
        if (!FOOD_INFO[itemId]) return { problem: "Alimento desconocido en el catálogo." };
        label = FOOD_INFO[itemId].name;
        break;
      case "alergeno":
        if (!(itemId in ALLERGEN_LABEL)) return { problem: "Alérgeno desconocido." };
        label = ALLERGEN_LABEL[itemId as keyof typeof ALLERGEN_LABEL];
        break;
      case "categoria":
        if (!(PREF_CATEGORIES as readonly string[]).includes(itemId)) return { problem: "Categoría desconocida." };
        break;
      case "patron":
        if (!PATTERNS[itemId]) return { problem: "Patrón alimentario desconocido." };
        if (kind !== "patron") return { problem: "Un patrón se guarda como patrón." };
        label = PATTERNS[itemId].label;
        break;
      case "texto": {
        // Texto propio («ají de mi abuela»): sin datos de salud adicionales, solo el nombre (máximo 60).
        itemId = itemId.replace(/\s+/g, " ").slice(0, 60);
        if (itemId.length < 2) return { problem: "Escribe al menos 2 letras." };
        label = itemId;
        itemId = itemId.toLowerCase();
        break;
      }
      case "ninguno":
        if (!DECLARATION_KINDS.includes(kind)) return { problem: "Declaración no válida." };
        itemId = "ninguno";
        label = null;
        break;
    }
    if (!itemId) return { problem: "Datos no válidos." };
    out.set(`${kind}|${itemType}|${itemId}`, { kind, itemType, itemId, label });
  }
  const items = [...out.values()];
  // Contradicciones que no se guardan sin aclarar.
  for (const k of DECLARATION_KINDS) {
    const declared = items.some((i) => i.kind === k && i.itemType === "ninguno");
    const listed = items.some((i) => i.kind === k && i.itemType !== "ninguno");
    if (declared && listed)
      return {
        problem:
          k === "alergia"
            ? "Marcaste «No tengo alergias conocidas» y también una alergia. Deja solo una de las dos."
            : k === "intolerancia"
              ? "Marcaste «No tengo intolerancias conocidas» y también una intolerancia. Deja solo una de las dos."
              : k === "encanta"
                ? "Marcaste «No tengo alimentos favoritos específicos» y también un favorito. Deja solo una de las dos."
                : "Marcaste «Como de todo» y también un patrón alimentario. Deja solo una de las dos.",
      };
  }
  const strict = new Set(items.filter((i) => i.kind === "alergia" || i.kind === "intolerancia").map((i) => `${i.itemType}|${i.itemId}`));
  const clash = items.find((i) => (i.kind === "encanta" || i.kind === "mantener") && strict.has(`${i.itemType}|${i.itemId}`));
  if (clash) return { problem: `«${clash.label ?? clash.itemId}» está marcado como alergia o intolerancia y también como favorito. La alergia manda: quítalo de favoritos.` };
  return { items };
}

type Row = { kind: PrefKind; item_type: PrefItemType; item_id: string; label: string | null };

export async function readPreferences(c: PoolClient): Promise<Preferences> {
  const [r, v] = await Promise.all([
    c.query<Row>("select kind, item_type, item_id, label from app.food_preference order by created_at, kind, item_id"),
    c.query<{ version: number; updated_at: Date }>("select version, updated_at from app.preference_version"),
  ]);
  return {
    items: r.rows.map((x) => ({ kind: x.kind, itemType: x.item_type, itemId: x.item_id, label: x.label })),
    version: v.rows[0]?.version ?? 0,
    updatedAt: v.rows[0]?.updated_at?.toISOString() ?? null,
  };
}

export const getPreferences = (userId: string) => asUser(userId, readPreferences);

export class PreferenceConflict extends Error {
  constructor(public current: Preferences) {
    super("Otro dispositivo guardó tus preferencias antes. Revisa la versión guardada.");
  }
}

/**
 * Reemplaza las preferencias. `baseVersion` es la versión que la persona vio: si otro dispositivo guardó antes, no
 * se pisa (409). La primera vez la versión es 0. Todo en una transacción: o queda la lista completa o nada.
 */
export async function savePreferences(userId: string, items: FoodPreference[], baseVersion: number): Promise<Preferences> {
  return asUser(userId, async (c) => {
    // Crea o bloquea la fila de versión para que dos guardados simultáneos no se mezclen. Si la crea esta
    // transacción, la persona no tenía preferencias guardadas (versión 0).
    const created = await c.query("insert into app.preference_version (user_id, version) values ($1, 1) on conflict (user_id) do nothing returning version", [userId]);
    const v = await c.query<{ version: number }>("select version from app.preference_version for update");
    const current = created.rowCount ? 0 : v.rows[0].version;
    if (current !== baseVersion) throw new PreferenceConflict(await readPreferences(c));
    await c.query("delete from app.food_preference");
    for (const i of items)
      await c.query("insert into app.food_preference (user_id, kind, item_type, item_id, label) values ($1, $2, $3, $4, $5)", [
        userId,
        i.kind,
        i.itemType,
        i.itemId,
        i.label ?? null,
      ]);
    await c.query("update app.preference_version set version = $1, updated_at = now()", [current + 1]);
    return readPreferences(c);
  });
}
