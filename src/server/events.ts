// Eventos de producto (fase C4.3): solo tipo, hora y un hash de la cuenta o del grupo. Sin datos de salud, sin
// alimentos, sin textos. Si falla, la acción de la persona no se ve afectada.
import { createHash } from "node:crypto";
import { db, hasDatabase } from "./db";
import { userHash } from "./metrics";

export const EVENT_KINDS = [
  "cuenta_creada",
  "onboarding_completo",
  "minuta_generada",
  "pdf_descargado",
  "comida_registrada",
  "vida_real_usado",
  "momento_fun_usado",
  "grupo_creado",
  "invitacion_creada",
  "invitacion_aceptada",
  "minuta_grupo_generada",
  "propuesta_aceptada",
  "pdf_grupo_descargado",
  "dia_activo",
  "asistente_usado",
  "error_app",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const householdHash = (id: string) => createHash("sha256").update(`e4f-hh:${id}`).digest("hex").slice(0, 12);

export async function recordEvent(kind: EventKind, userId: string | null, householdId?: string | null) {
  if (!hasDatabase()) return;
  try {
    await db().query("insert into app.product_event (kind, user_hash, household_hash) values ($1, $2, $3)", [
      kind,
      userId ? userHash(userId) : null,
      householdId ? householdHash(householdId) : null,
    ]);
  } catch {
    // Métrica perdida: no se reintenta ni se registra el contenido.
  }
}

/** Beta (A6): marca, como mucho una vez al día por cuenta (hora de Chile), que la persona usó la app. */
export async function recordActiveDay(userId: string) {
  if (!hasDatabase()) return;
  try {
    const h = userHash(userId);
    await db().query(
      `insert into app.product_event (kind, user_hash)
       select 'dia_activo', $1::text where not exists (
         select 1 from app.product_event where kind = 'dia_activo' and user_hash = $1
            and at >= (date_trunc('day', now() at time zone 'America/Santiago') at time zone 'America/Santiago'))`,
      [h],
    );
  } catch {
    // Métrica perdida.
  }
}
