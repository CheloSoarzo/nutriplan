// Objetivos diarios históricos (fase B). Un día pasado conserva los objetivos con que se vivió: si la persona
// cambia su perfil, solo cambian hoy y los días futuros. Ver db/migrations/011_daily_target.sql.
import type { PoolClient } from "pg";
import type { DayType, Macros } from "@/core/nutrition";
import { dayTypeFor, type Training } from "@/core/day-type";
import { computeTargets, profileProblem, safetyFor, type BodyProfile } from "@/core/targets";
import { targetFor } from "@/mocks/plan";

export type TargetTable = Record<DayType, Macros>;

/**
 * Tabla de objetivos por tipo de día vigente en `date`. null = sin objetivos (perfil incompleto o plan bloqueado
 * por una condición de salud: ahí no se muestran objetivos, tampoco los guardados antes).
 * - Días pasados: la tabla guardada; si nunca se guardó, se calcula ahora y queda fija.
 * - Hoy: sigue al perfil (si cambió, se actualiza la fila de hoy).
 * - Futuro: en vivo, sin guardar.
 */
export async function baseForDay(
  c: PoolClient,
  userId: string,
  date: string,
  today: string,
  body: BodyProfile | null,
): Promise<TargetTable | null> {
  if (!body || profileProblem(body, today) || safetyFor(body).planBlocked) return null;
  if (date > today) return computeTargets(body, today);
  const r = await c.query<{ base: TargetTable; profile_updated_at: string | null }>(
    "select base, profile_updated_at from app.daily_target where day = $1",
    [date],
  );
  const row = r.rows[0];
  if (row && (date < today || row.profile_updated_at === body.updatedAt)) return row.base;
  const base = computeTargets(body, today);
  await c.query(
    `insert into app.daily_target (user_id, day, base, profile_updated_at) values ($1, $2, $3, $4)
     on conflict (user_id, day) do update set base = excluded.base, profile_updated_at = excluded.profile_updated_at, updated_at = now()
     where app.daily_target.day = $5`,
    [userId, date, JSON.stringify(base), body.updatedAt ?? null, today],
  );
  // Si otra solicitud fijó un día pasado al mismo tiempo, manda lo guardado.
  if (date < today) {
    const again = await c.query<{ base: TargetTable }>("select base from app.daily_target where day = $1", [date]);
    return again.rows[0]?.base ?? base;
  }
  return base;
}

/** Objetivo del día: tipo de día según los entrenamientos de esa fecha, con la tabla vigente ese día. */
export function dayTarget(base: TargetTable | null, trainings: Training[], date: string): { type: DayType; target: Macros | null } {
  const ofDay = trainings.filter((t) => t.date === date);
  const type = dayTypeFor(ofDay);
  return { type, target: base ? targetFor(type, ofDay, base) : null };
}
