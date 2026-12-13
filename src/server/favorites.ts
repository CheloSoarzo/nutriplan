// Favoritos (fase C1): alimentos favoritos y comidas habituales («dos huevos, una marraqueta y café»).
// Una comida habitual guarda solo referencias y cantidades: los valores los calcula el servidor al registrar, y
// registrarla siempre pasa por la pantalla de confirmación (fecha, momento y cantidades) con clave idempotente.
import type { PoolClient } from "pg";
import { MAX_ITEMS, SLOTS, UNITS, type ItemInput, type Slot } from "@/core/meal-log";
import { asUser } from "./db";
import { resolveFoods } from "./foods";

export type Favorite = {
  id: string;
  kind: "alimento" | "comida";
  name: string;
  foodRef: string | null;
  slot: Slot | null;
  items: ItemInput[] | null;
  version: number;
  updatedAt: string;
};

const COLS = `id, kind, name, food_ref as "foodRef", slot, items, version, to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "updatedAt"`;
const REF = /^(catalog|custom):[A-Za-z0-9_-]{1,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_FAVORITES = 100;

export class FavoriteError extends Error {
  constructor(public status: number, message: string, public current?: Favorite | null) {
    super(message);
  }
}

export type FavoriteInput =
  | { kind: "alimento"; ref: string }
  | { kind: "comida"; name: string; slot: Slot | null; items: ItemInput[] };

function parseItems(v: unknown): ItemInput[] | string {
  if (!Array.isArray(v) || !v.length) return "Agrega al menos un alimento.";
  if (v.length > MAX_ITEMS) return `Máximo ${MAX_ITEMS} alimentos.`;
  const out: ItemInput[] = [];
  for (const raw of v) {
    const it = (raw ?? {}) as Record<string, unknown>;
    if (typeof it.ref !== "string" || !REF.test(it.ref)) return "Hay un alimento sin datos.";
    if (!(UNITS as readonly unknown[]).includes(it.unit)) return "Unidad no válida.";
    const q = it.quantity;
    if (typeof q !== "number" || !Number.isFinite(q) || q <= 0 || q > 5000) return "Revisa las cantidades.";
    out.push({ ref: it.ref, quantity: Math.round(q * 100) / 100, unit: it.unit as ItemInput["unit"] });
  }
  return out;
}

/** Valida lo que manda el teléfono. Nunca acepta valores nutricionales. */
export function parseFavorite(v: unknown, partial = false): { fav: Partial<FavoriteInput> & { kind?: string } } | { problem: string } {
  if (!v || typeof v !== "object" || Array.isArray(v)) return { problem: "Datos no válidos." };
  const x = v as Record<string, unknown>;
  if (!partial && x.kind === "alimento") {
    if (typeof x.ref !== "string" || !REF.test(x.ref)) return { problem: "Alimento no válido." };
    return { fav: { kind: "alimento", ref: x.ref } };
  }
  if (!partial && x.kind !== "comida") return { problem: "Tipo de favorito no válido." };
  const out: Record<string, unknown> = partial ? {} : { kind: "comida" };
  if (!partial || "name" in x) {
    const name = typeof x.name === "string" ? x.name.replace(/\s+/g, " ").trim() : "";
    if (name.length < 1 || name.length > 80) return { problem: "Ponle un nombre (máximo 80 letras)." };
    out.name = name;
  }
  if (!partial || "slot" in x) {
    if (x.slot !== null && x.slot !== undefined && !(SLOTS as readonly unknown[]).includes(x.slot)) return { problem: "Momento no válido." };
    out.slot = (x.slot as Slot | undefined) ?? null;
  }
  if (!partial || "items" in x) {
    const items = parseItems(x.items);
    if (typeof items === "string") return { problem: items };
    out.items = items;
  }
  return { fav: out as Partial<FavoriteInput> };
}

export const listFavorites = (userId: string) =>
  asUser(userId, async (c) => (await c.query<Favorite>(`select ${COLS} from app.favorite order by kind, lower(name)`)).rows);

async function checkRefs(c: PoolClient, refs: string[]) {
  const found = await resolveFoods(c, refs);
  const missing = refs.filter((r) => !found.has(r));
  if (missing.length) throw new FavoriteError(422, "Uno de los alimentos ya no existe o no tiene datos completos.");
  return found;
}

const sameItems = (a: ItemInput[] | null, b: ItemInput[]) =>
  !!a && a.length === b.length && a.every((x, i) => x.ref === b[i].ref && x.quantity === b[i].quantity && x.unit === b[i].unit);

/** Agrega un favorito. Repetir la misma acción (doble toque, reintento) devuelve el existente sin duplicar. */
export async function addFavorite(userId: string, f: FavoriteInput): Promise<{ favorite: Favorite; duplicate: boolean }> {
  return asUser(userId, async (c) => {
    const count = await c.query<{ n: string }>("select count(*) as n from app.favorite");
    if (f.kind === "alimento") {
      const prev = await c.query<Favorite>(`select ${COLS} from app.favorite where kind = 'alimento' and food_ref = $1`, [f.ref]);
      if (prev.rows[0]) return { favorite: prev.rows[0], duplicate: true };
      if (Number(count.rows[0].n) >= MAX_FAVORITES) throw new FavoriteError(422, `Máximo ${MAX_FAVORITES} favoritos.`);
      const food = (await checkRefs(c, [f.ref])).get(f.ref)!;
      const r = await c.query<Favorite>(
        `insert into app.favorite (user_id, kind, name, food_ref) values ($1, 'alimento', $2, $3)
         on conflict do nothing returning ${COLS}`,
        [userId, food.name.slice(0, 80), f.ref],
      );
      if (r.rows[0]) return { favorite: r.rows[0], duplicate: false };
      const again = await c.query<Favorite>(`select ${COLS} from app.favorite where kind = 'alimento' and food_ref = $1`, [f.ref]);
      return { favorite: again.rows[0], duplicate: true };
    }
    const prev = await c.query<Favorite>(`select ${COLS} from app.favorite where kind = 'comida' and lower(name) = lower($1)`, [f.name]);
    if (prev.rows[0]) {
      if (sameItems(prev.rows[0].items, f.items)) return { favorite: prev.rows[0], duplicate: true };
      throw new FavoriteError(409, `Ya tienes una comida habitual llamada «${prev.rows[0].name}».`, prev.rows[0]);
    }
    if (Number(count.rows[0].n) >= MAX_FAVORITES) throw new FavoriteError(422, `Máximo ${MAX_FAVORITES} favoritos.`);
    await checkRefs(c, f.items.map((i) => i.ref));
    const r = await c.query<Favorite>(
      `insert into app.favorite (user_id, kind, name, slot, items) values ($1, 'comida', $2, $3, $4::jsonb) returning ${COLS}`,
      [userId, f.name, f.slot, JSON.stringify(f.items)],
    );
    return { favorite: r.rows[0], duplicate: false };
  });
}

/** Cambia una comida habitual. `version` evita pisar un cambio hecho en otro dispositivo. */
export async function updateFavorite(userId: string, id: string, version: number, patch: { name?: string; slot?: Slot | null; items?: ItemInput[] }) {
  if (!UUID.test(id)) throw new FavoriteError(404, "No encontramos ese favorito.");
  return asUser(userId, async (c) => {
    const cur = await c.query<Favorite>(`select ${COLS} from app.favorite where id = $1 for update`, [id]);
    const f = cur.rows[0];
    if (!f) throw new FavoriteError(404, "No encontramos ese favorito.");
    if (f.kind !== "comida") throw new FavoriteError(422, "Solo las comidas habituales se editan.");
    if (f.version !== version) throw new FavoriteError(409, "Otro dispositivo cambió esta comida habitual. Revisa la versión guardada.", f);
    if (patch.items) await checkRefs(c, patch.items.map((i) => i.ref));
    if (patch.name && patch.name.toLowerCase() !== f.name.toLowerCase()) {
      const dup = await c.query("select 1 from app.favorite where kind = 'comida' and lower(name) = lower($1) and id <> $2", [patch.name, id]);
      if (dup.rowCount) throw new FavoriteError(409, `Ya tienes una comida habitual llamada «${patch.name}».`);
    }
    const r = await c.query<Favorite>(
      `update app.favorite set name = coalesce($2, name), slot = case when $3 then $4 else slot end,
         items = coalesce($5::jsonb, items), version = version + 1, updated_at = now()
       where id = $1 returning ${COLS}`,
      [id, patch.name ?? null, "slot" in patch, patch.slot ?? null, patch.items ? JSON.stringify(patch.items) : null],
    );
    return r.rows[0];
  });
}

/** Quita un favorito por id o, para alimentos, por referencia. true si existía. */
export async function removeFavorite(userId: string, by: { id?: string; ref?: string }): Promise<boolean> {
  if (by.id && !UUID.test(by.id)) return false;
  if (by.ref && !REF.test(by.ref)) return false;
  return asUser(userId, async (c) =>
    by.id
      ? (await c.query("delete from app.favorite where id = $1", [by.id])).rowCount === 1
      : (await c.query("delete from app.favorite where kind = 'alimento' and food_ref = $1", [by.ref])).rowCount === 1,
  );
}

export async function getFavorite(userId: string, id: string): Promise<Favorite | null> {
  if (!UUID.test(id)) return null;
  return asUser(userId, async (c) => (await c.query<Favorite>(`select ${COLS} from app.favorite where id = $1`, [id])).rows[0] ?? null);
}
