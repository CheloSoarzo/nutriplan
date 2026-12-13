// Derechos sobre los datos (P0-7, SEG-03): exportar todo lo de la cuenta y eliminarla.
// La eliminación borra a la persona en "user"; las claves foráneas borran en cascada sesiones, cuentas de
// acceso, perfil y estado, memoria, conversaciones, consumo de IA, consentimientos, habilitación y (fase B) diario
// de comidas con sus ingredientes, alimentos propios, objetivos históricos y agua.
// Los pagos quedan anonimizados (migración 009). Los respaldos diarios del servidor conservan copias hasta que
// rotan (14 días según la configuración informada; ver docs/operacion/respaldos.md).
import { db, asUser } from "./db";

export async function exportAccount(userId: string) {
  const pool = db();
  const user = (
    await pool.query<{ id: string; name: string; email: string; createdAt: Date; image: string | null }>(
      'select id, name, email, "createdAt", image from "user" where id = $1',
      [userId],
    )
  ).rows[0];
  const logins = (
    await pool.query<{ providerId: string; createdAt: Date }>('select "providerId", "createdAt" from account where "userId" = $1', [userId])
  ).rows;
  const access = (
    await pool.query("select status, trial_ends_at, paid_until, updated_at from app.account_access where user_id = $1", [userId])
  ).rows[0] ?? null;
  const payments = (
    await pool.query(
      "select provider, external_reference, amount_clp, days, status, created_at, paid_at from app.payment where user_id = $1 order by created_at",
      [userId],
    )
  ).rows;
  const own = await asUser(userId, async (c) => ({
    state: (await c.query("select data, updated_at from app.user_state")).rows[0] ?? null,
    memory: (await c.query("select kind, text, created_at from app.memory_item order by created_at")).rows,
    conversation: (await c.query("select role, content, created_at from app.conversation_turn order by position")).rows,
    consents: (await c.query("select kind, version, granted, created_at from app.consent order by created_at, id")).rows,
    aiUsage: (await c.query("select at, line->>'provider' as provider, line->>'mode' as mode from app.ai_usage order by at")).rows,
    // Fase B: diario, alimentos propios, objetivos históricos y agua.
    meals: (
      await c.query(
        `select id, to_char(consumed_on, 'YYYY-MM-DD') as fecha, to_char(consumed_time, 'HH24:MI') as hora, time_zone, slot, origin,
                planned_meal_id, title, kcal, protein, carbs, fat, fiber, created_at, updated_at
           from app.meal_log order by consumed_on, created_at`,
      )
    ).rows,
    mealItems: (
      await c.query(
        "select meal_id, position, food_ref, name, grams, quantity, unit, per100, kcal, protein, carbs, fat, fiber, source, estimated from app.meal_log_item order by meal_id, position",
      )
    ).rows,
    customFoods: (
      await c.query("select name, protein, carbs, fat, fiber, label_kcal, basis, unit_name, unit_grams, source, estimated, created_at from app.custom_food order by created_at")
    ).rows,
    dailyTargets: (await c.query("select to_char(day, 'YYYY-MM-DD') as fecha, base, created_at, updated_at from app.daily_target order by day")).rows,
    water: (
      await c.query("select to_char(consumed_on, 'YYYY-MM-DD') as fecha, to_char(consumed_time, 'HH24:MI') as hora, ml, label, created_at from app.water_log order by consumed_on, created_at")
    ).rows,
    // Fase C1: preferencias del selector, favoritos y búsquedas recientes.
    preferences: (await c.query("select kind as tipo, item_type as clase, item_id as id, label as nombre, created_at from app.food_preference order by created_at")).rows,
    favorites: (await c.query("select kind as tipo, name as nombre, food_ref as alimento, slot as momento, items as alimentos, created_at, updated_at from app.favorite order by created_at")).rows,
    searches: (await c.query("select query as busqueda, chosen_ref as elegido, created_at from app.food_search order by created_at")).rows,
  }));
  return {
    formato: "eat4fun-exportacion-v3",
    generado: new Date().toISOString(),
    cuenta: user ? { id: user.id, nombre: user.name, correo: user.email, creada: user.createdAt, imagen: user.image } : null,
    accesos: logins.map((l) => ({ proveedor: l.providerId, desde: l.createdAt })),
    habilitacion: access,
    pagos: payments,
    perfil_y_datos: own.state,
    memoria_del_asistente: own.memory,
    conversacion: own.conversation,
    consentimientos: own.consents,
    uso_de_ia: own.aiUsage,
    diario_de_comidas: own.meals.map((m) => ({ ...m, alimentos: own.mealItems.filter((i) => i.meal_id === m.id) })),
    alimentos_propios: own.customFoods,
    objetivos_por_dia: own.dailyTargets,
    agua: own.water,
    preferencias_alimentarias: own.preferences,
    favoritos: own.favorites,
    busquedas_recientes: own.searches,
  };
}

/** Elimina la cuenta y todo lo asociado (en cascada). Devuelve true si existía. */
export async function deleteAccount(userId: string): Promise<boolean> {
  const r = await db().query('delete from "user" where id = $1', [userId]);
  return (r.rowCount ?? 0) > 0;
}
