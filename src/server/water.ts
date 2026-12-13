// Registro de agua (fase B). Sin meta universal: la app no inventa cuánto debe tomar cada persona.
import type { PoolClient } from "pg";
import { isIsoDate } from "@/core/dates";
import { asUser } from "./db";

export type WaterEntry = { id: string; date: string; time: string | null; ml: number; label: string | null; version: number };

const COLS = "id, to_char(consumed_on, 'YYYY-MM-DD') as date, to_char(consumed_time, 'HH24:MI') as time, ml, label, version";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const KEY = /^[A-Za-z0-9:_.-]{8,120}$/;

export async function listWater(c: PoolClient, date: string): Promise<WaterEntry[]> {
  const r = await c.query<WaterEntry>(`select ${COLS} from app.water_log where consumed_on = $1 order by consumed_time nulls last, created_at`, [date]);
  return r.rows;
}

export type WaterInput = { date: string; time: string | null; ml: number; label: string | null; idempotencyKey: string | null };

export function parseWater(v: unknown, today: string, partial = false): { water: Partial<WaterInput> } | { problem: string } {
  if (!v || typeof v !== "object") return { problem: "Datos no válidos." };
  const x = v as Record<string, unknown>;
  const out: Partial<WaterInput> = {};
  if (!partial || "date" in x) {
    if (!isIsoDate(x.date) || x.date > today) return { problem: "Fecha no válida." };
    out.date = x.date;
  }
  if (!partial || "ml" in x) {
    if (typeof x.ml !== "number" || !Number.isInteger(x.ml) || x.ml < 1 || x.ml > 5000) return { problem: "Indica una cantidad entre 1 y 5.000 ml." };
    out.ml = x.ml;
  }
  if ("time" in x) {
    if (x.time !== null && !(typeof x.time === "string" && TIME.test(x.time))) return { problem: "Hora no válida." };
    out.time = (x.time as string | null) ?? null;
  } else if (!partial) out.time = null;
  if ("label" in x || !partial) out.label = typeof x.label === "string" && x.label.trim() ? x.label.trim().slice(0, 30) : null;
  if (!partial) {
    if (x.idempotencyKey !== undefined && x.idempotencyKey !== null && !(typeof x.idempotencyKey === "string" && KEY.test(x.idempotencyKey)))
      return { problem: "Clave de envío no válida." };
    out.idempotencyKey = (x.idempotencyKey as string | undefined) ?? null;
  }
  return { water: out };
}

export class WaterError extends Error {
  constructor(public status: number, message: string, public current?: WaterEntry | null) {
    super(message);
  }
}

export async function addWater(userId: string, w: WaterInput): Promise<{ entry: WaterEntry; duplicate: boolean }> {
  const run = () =>
    asUser(userId, async (c) => {
      if (w.idempotencyKey) {
        const f = await c.query<WaterEntry>(`select ${COLS} from app.water_log where idempotency_key = $1`, [w.idempotencyKey]);
        if (f.rows[0]) return { entry: f.rows[0], duplicate: true };
      }
      const r = await c.query<WaterEntry>(
        `insert into app.water_log (user_id, consumed_on, consumed_time, ml, label, idempotency_key) values ($1, $2, $3, $4, $5, $6) returning ${COLS}`,
        [userId, w.date, w.time, w.ml, w.label, w.idempotencyKey],
      );
      return { entry: r.rows[0], duplicate: false };
    });
  try {
    return await run();
  } catch (e) {
    if ((e as { code?: string }).code === "23505") return run();
    throw e;
  }
}

export async function updateWater(userId: string, id: string, version: number, patch: Partial<WaterInput>): Promise<WaterEntry> {
  if (!UUID.test(id)) throw new WaterError(404, "El registro ya no existe.");
  return asUser(userId, async (c) => {
    const r = await c.query<WaterEntry>(
      `update app.water_log set consumed_on = coalesce($3, consumed_on), consumed_time = case when $6 then $4::time else consumed_time end,
         ml = coalesce($5, ml), version = version + 1, updated_at = now()
       where id = $1 and version = $2 returning ${COLS}`,
      [id, version, patch.date ?? null, patch.time ?? null, patch.ml ?? null, patch.time !== undefined],
    );
    if (r.rows[0]) return r.rows[0];
    const cur = await c.query<WaterEntry>(`select ${COLS} from app.water_log where id = $1`, [id]);
    if (cur.rows[0]) throw new WaterError(409, "Este registro cambió en otro dispositivo.", cur.rows[0]);
    throw new WaterError(404, "El registro ya no existe.");
  });
}

export async function deleteWater(userId: string, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  return asUser(userId, async (c) => (await c.query("delete from app.water_log where id = $1", [id])).rowCount === 1);
}

export async function waterHistory(userId: string, from: string, to: string) {
  return asUser(userId, async (c) => {
    const r = await c.query<{ date: string; ml: number }>(
      "select to_char(consumed_on, 'YYYY-MM-DD') as date, sum(ml)::int as ml from app.water_log where consumed_on between $1 and $2 group by consumed_on order by consumed_on",
      [from, to],
    );
    return r.rows;
  });
}
