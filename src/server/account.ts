// Derechos sobre los datos (P0-7, SEG-03): exportar todo lo de la cuenta y eliminarla.
// La eliminación borra a la persona en "user"; las claves foráneas borran en cascada sesiones, cuentas de
// acceso, perfil y estado, memoria, conversaciones, consumo de IA, consentimientos, habilitación y (fase B) diario
// de comidas con sus ingredientes, alimentos propios, objetivos históricos y agua; (fase C2) minutas con sus
// versiones, lista de compras y peso de unidades.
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
    // Fase C2: minutas con todas sus versiones, lista de compras y peso real de unidades.
    plans: (await c.query("select id, period as periodo, to_char(start_date, 'YYYY-MM-DD') as desde, to_char(end_date, 'YYYY-MM-DD') as hasta, current_version as version_vigente, status as estado, created_at, updated_at from app.meal_plan order by created_at")).rows,
    planVersions: (await c.query("select plan_id, version, reason as motivo, inputs as entradas, days as dias, totals as totales, catalog_version, recipes_version, created_at from app.meal_plan_version order by plan_id, version")).rows,
    shopping: (await c.query("select plan_id, food_id, name as nombre, category as categoria, needed as cantidad_minuta, units as unidades, unit_label, qty_text as cantidad_tuya, checked as comprado, at_home as en_casa, manual, orphan as fuera_de_minuta, updated_at, buy_text as compra_tuya, price_clp as precio, transferred_at as pasado_a_despensa from app.shopping_item order by plan_id, category, name")).rows,
    units: (await c.query("select food_id as alimento, name as unidad, grams as gramos, updated_at from app.food_unit order by food_id")).rows,
    // Fase C3: despensa, sobras, precios propios, presupuesto y meal prep.
    pantry: (await c.query("select food_id as alimento, name as nombre, quantity as cantidad, unit as unidad, to_char(added_on, 'YYYY-MM-DD') as agregado, to_char(expires_on, 'YYYY-MM-DD') as vence, status as estado, location as ubicacion, source as origen, updated_at from app.pantry_item where household_id is null order by added_on")).rows,
    leftovers: (await c.query("select name as nombre, recipe_id as receta, portions as porciones, grams as gramos, to_char(prepared_on, 'YYYY-MM-DD') as preparada, storage as guardada_en, to_char(stored_on, 'YYYY-MM-DD') as guardada, to_char(thawed_on, 'YYYY-MM-DD') as descongelada, status as estado, exclude_from_plan as excluida_de_minutas, updated_at from app.leftover order by created_at")).rows,
    prices: (await c.query("select food_id as alimento, name as nombre, price_clp as precio, unit_label as envase, grams as gramos, to_char(observed_on, 'YYYY-MM-DD') as fecha, store as tienda, region, source as origen, source_ref as fuente from app.food_price where household_id is null order by observed_on")).rows,
    budget: (await c.query("select period as periodo, amount_clp as monto, updated_at from app.food_budget")).rows[0] ?? null,
    mealPreps: (await c.query("select plan_id, plan_version, inputs as entradas, result as resultado, created_at from app.meal_prep order by created_at")).rows,
    // Fase C4: tu participación en grupos (solo tus datos: no incluye los perfiles ni porciones de otras personas).
    memberships: (
      await c.query(
        `select h.name as grupo, m.role as rol, m.status as estado, m.display_name as nombre_visible, m.consent_version as consentimiento,
                m.consent_at as consentimiento_desde, m.share_portions as compartir_porciones, m.share_trainings as compartir_entrenamientos,
                m.include_individual as incluir_comidas_individuales, m.joined_at as desde, m.left_at as hasta
           from app.household_member m left join app.household h on h.id = m.household_id
          where m.user_id = app.current_user_id() order by m.joined_at`,
      )
    ).rows,
    householdPortions: (await c.query("select plan_id, version, portions as porciones, created_at from app.household_plan_portion where user_id = app.current_user_id() order by plan_id, version")).rows,
    householdResponses: (await c.query("select plan_id, version, decision, personal_plan_id as minuta_personal, personal_version as version_personal, at from app.household_plan_response where user_id = app.current_user_id() order by at")).rows,
  }));
  return {
    formato: "eat4fun-exportacion-v6",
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
    minutas: own.plans.map((p) => ({ ...p, versiones: own.planVersions.filter((v) => v.plan_id === p.id) })),
    lista_de_compras: own.shopping,
    unidades_propias: own.units,
    despensa: own.pantry,
    sobras: own.leftovers,
    precios_propios: own.prices,
    presupuesto: own.budget,
    meal_prep: own.mealPreps,
    grupos: own.memberships,
    porciones_en_grupos: own.householdPortions,
    respuestas_a_minutas_del_grupo: own.householdResponses,
  };
}

/** Elimina la cuenta y todo lo asociado (en cascada). Devuelve true si existía. */
/**
 * Elimina la cuenta y deja su huella en el registro de bajas (025) en la misma transacción, para que restaurar un
 * respaldo anterior no la reactive (db/ops/reaplicar-bajas.sql).
 */
export async function deleteAccount(userId: string): Promise<boolean> {
  const c = await db().connect();
  try {
    await c.query("begin");
    const who = await c.query<{ email: string }>('select email from "user" where id = $1', [userId]);
    const r = await c.query('delete from "user" where id = $1', [userId]);
    if (r.rowCount) await c.query("insert into app.deletion_ledger (id_hash) values (app.account_id_hash($1)) on conflict do nothing", [userId]);
    await c.query("commit");
    // Una prueba gratis por persona: el correo eliminado queda marcado como «prueba usada» (solo su huella).
    if (who.rows[0]) await (await import("./signup-guard")).rememberTrialUsed(who.rows[0].email);
    return (r.rowCount ?? 0) > 0;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
