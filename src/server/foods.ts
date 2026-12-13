// Alimentos para el diario (fase B): catálogo de demostración + alimentos propios de cada persona (RLS).
// Una referencia es «catalog:<id>» o «custom:<uuid>». Listo para que la fase C cambie el catálogo por uno en
// PostgreSQL sin tocar el diario: el diario guarda la foto de los valores usados.
import type { PoolClient } from "pg";
import { CATALOG } from "@/mocks/catalog";
import { catalogFood } from "@/lib/food-data";
export { catalogFood };
import { FOOD_INFO } from "@/core/restrictions";
import { parseCustomFood, type FoodData } from "@/core/meal-log";
import { asUser } from "./db";

type CustomRow = {
  id: string;
  name: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string | null;
  label_kcal: string | null;
  basis: "g" | "ml";
  unit_name: string | null;
  unit_grams: string | null;
  source: "etiqueta" | "persona" | "estimado";
  estimated: boolean;
};

const SOURCE_LABEL = { etiqueta: "Etiqueta del producto", persona: "Valores ingresados por ti", estimado: "Estimación tuya" };

function fromRow(r: CustomRow): FoodData & { custom: true; labelKcal: number | null } {
  return {
    ref: `custom:${r.id}`,
    name: r.name,
    per100: { protein: Number(r.protein), carbs: Number(r.carbs), fat: Number(r.fat), fiber: r.fiber === null ? null : Number(r.fiber) },
    basis: r.basis,
    portionGrams: r.unit_grams === null ? null : Number(r.unit_grams),
    portionName: r.unit_name,
    source: SOURCE_LABEL[r.source],
    estimated: r.estimated,
    custom: true,
    labelKcal: r.label_kcal === null ? null : Number(r.label_kcal),
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resuelve referencias dentro de una transacción de la persona (RLS: solo ve sus alimentos propios). */
export async function resolveFoods(c: PoolClient, refs: string[]): Promise<Map<string, FoodData>> {
  const out = new Map<string, FoodData>();
  const custom: string[] = [];
  for (const ref of new Set(refs)) {
    const [kind, id] = ref.split(":");
    if (kind === "catalog") {
      const f = catalogFood(id);
      if (f) out.set(ref, f);
    } else if (kind === "custom" && UUID.test(id)) custom.push(id);
  }
  if (custom.length) {
    const r = await c.query<CustomRow>("select * from app.custom_food where id = any($1::uuid[])", [custom]);
    for (const row of r.rows) out.set(`custom:${row.id}`, fromRow(row));
  }
  return out;
}

const plain = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/** Busca en el catálogo y en los alimentos propios. Sin texto: todos los propios y el catálogo completo. */
export async function searchFoods(userId: string, q: string): Promise<FoodData[]> {
  const term = plain(q).slice(0, 60);
  const catalog = Object.keys(CATALOG)
    .map((id) => catalogFood(id)!)
    .filter((f) => {
      if (!term) return true;
      const names = [f.name, ...(FOOD_INFO[f.ref.slice(8)]?.synonyms ?? [])].map(plain);
      return names.some((n) => n.includes(term) || term.split(/\s+/).every((w) => n.includes(w)));
    });
  const custom = await asUser(userId, async (c) => {
    const r = await c.query<CustomRow>(
      "select * from app.custom_food order by updated_at desc limit 200",
    );
    return r.rows.map(fromRow).filter((f) => !term || plain(f.name).includes(term));
  });
  return [...custom, ...catalog].slice(0, 60);
}

export type CreateFoodResult = { food: FoodData } | { problem: string; status: number };

export async function createCustomFood(userId: string, input: unknown): Promise<CreateFoodResult> {
  const parsed = parseCustomFood(input);
  if ("problem" in parsed) return { problem: parsed.problem, status: 422 };
  const f = parsed.food;
  return asUser(userId, async (c) => {
    const dup = await c.query<CustomRow>("select * from app.custom_food where lower(name) = lower($1)", [f.name]);
    if (dup.rows[0]) return { problem: `Ya tienes un alimento llamado «${dup.rows[0].name}».`, status: 409 };
    const r = await c.query<CustomRow>(
      `insert into app.custom_food (user_id, name, protein, carbs, fat, fiber, label_kcal, basis, unit_name, unit_grams, source, estimated)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning *`,
      [userId, f.name, f.protein, f.carbs, f.fat, f.fiber, f.labelKcal, f.basis, f.unitName, f.unitGrams, f.source, f.estimated],
    );
    return { food: fromRow(r.rows[0]) };
  });
}

export async function deleteCustomFood(userId: string, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  return asUser(userId, async (c) => (await c.query("delete from app.custom_food where id = $1", [id])).rowCount === 1);
}
