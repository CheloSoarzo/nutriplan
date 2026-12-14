// Registro de auditoría de acciones administrativas (fase E, migración 024). Solo agrega filas.
// Nunca recibe notas libres, datos clínicos, contraseñas, tokens ni contenido nutricional: el detalle se arma aquí
// con claves y tipos fijos, no con lo que escriba la administración.
import type { PoolClient } from "pg";
import { db } from "./db";

export type AuditActor = { id: string | null; label: string };
export type AuditAction = "habilitar_dias" | "habilitar_sin_vencimiento" | "pausar" | "editar_nota" | "config_comercial" | "invitar_beta" | "revocar_invitacion" | "extender_prueba" | "descontar_reembolso";
export type AuditResult = "ok" | "error" | "rechazado";
type Scalar = string | number | boolean | null;

/** Cuenta de administración que actúa, como la guarda el registro («admin:correo»). */
export function adminActor(user: { id: string; email: string }): AuditActor {
  return { id: user.id, label: `admin:${user.email.trim().toLowerCase()}` };
}

/** Procesos automáticos (p. ej. el aviso de pago de Mercado Pago). */
export function systemActor(name: string): AuditActor {
  return { id: null, label: `sistema:${name}` };
}

const DETAIL_KEYS = new Set(["estado_antes", "estado_despues", "vence_antes", "vence_despues", "dias", "version", "motivo", "nota_cambiada", "prueba_antes", "prueba_despues", "vigentes", "cupo"]);

/** Detalle acotado: solo claves conocidas y valores simples cortos. Lo demás se descarta. */
export function auditDetail(input: Record<string, unknown>): Record<string, Scalar> {
  const out: Record<string, Scalar> = {};
  for (const [k, v] of Object.entries(input)) {
    if (!DETAIL_KEYS.has(k)) continue;
    if (v == null || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) out[k] = (v ?? null) as Scalar;
    else if (v instanceof Date) out[k] = v.toISOString();
    else if (typeof v === "string") out[k] = v.slice(0, 64);
  }
  return out;
}

export async function recordAdminAction(
  entry: { actor: AuditActor; action: AuditAction; target: string | null; result: AuditResult; detail?: Record<string, unknown> },
  client?: PoolClient,
) {
  await (client ?? db()).query(
    "insert into app.admin_audit (actor_id, actor, action, target_user_id, result, detail) values ($1, $2, $3, $4, $5, $6)",
    [entry.actor.id, entry.actor.label, entry.action, entry.target, entry.result, JSON.stringify(auditDetail(entry.detail ?? {}))],
  );
}

export type AuditRow = { at: string; actor: string; action: AuditAction; target: string | null; result: AuditResult; detail: Record<string, Scalar> };

export async function recentAdminActions(limit = 50): Promise<AuditRow[]> {
  const r = await db().query<{ at: Date; actor: string; action: AuditAction; target_user_id: string | null; result: AuditResult; detail: Record<string, Scalar> }>(
    "select at, actor, action, target_user_id, result, detail from app.admin_audit order by at desc, id desc limit $1",
    [Math.min(Math.max(1, Math.floor(limit)), 200)],
  );
  return r.rows.map((x) => ({ at: x.at.toISOString(), actor: x.actor, action: x.action, target: x.target_user_id, result: x.result, detail: x.detail }));
}
