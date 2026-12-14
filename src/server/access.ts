// Habilitación de cuentas en la base de datos (pago presencial). La regla vive en core/access.ts.
import { accessMode, accessState, extendPaid, initialAccess, trialDays, type AccessRow, type AccessState } from "@/core/access";
import { db } from "./db";
import { isAdmin, type CurrentUser } from "./auth";
import { privateJson } from "./session";
import { recordAdminAction, type AuditAction, type AuditActor } from "./admin-audit";

type Row = AccessRow & { note: string | null; updated_at: Date };

async function ensureRow(userId: string): Promise<Row> {
  const pool = db();
  const found = await pool.query<Row>(
    "select status, trial_ends_at, paid_until, note, updated_at from app.account_access where user_id = $1",
    [userId],
  );
  if (found.rows[0]) return found.rows[0];
  const u = await pool.query<{ createdAt: Date }>('select "createdAt" from "user" where id = $1', [userId]);
  const init = initialAccess(u.rows[0]?.createdAt ?? new Date(), accessMode(), trialDays());
  const ins = await pool.query<Row>(
    `insert into app.account_access (user_id, status, trial_ends_at, paid_until) values ($1, $2, $3, $4)
     on conflict (user_id) do update set user_id = excluded.user_id
     returning status, trial_ends_at, paid_until, note, updated_at`,
    [userId, init.status, init.trial_ends_at, init.paid_until],
  );
  return ins.rows[0];
}

export async function getAccess(user: CurrentUser): Promise<AccessState> {
  return accessState(await ensureRow(user.id), { admin: isAdmin(user), mode: accessMode() });
}

/** Para las API: null si puede usar la app; si no, la respuesta 403 lista para devolver. */
export async function accessDenied(user: CurrentUser): Promise<Response | null> {
  const a = await getAccess(user);
  return a.allowed
    ? null
    : privateJson({ error: "Tu cuenta no está habilitada. Revisa el estado en eat4fun.cl/cuenta.", acceso: a.kind }, { status: 403 });
}

export type AccountListItem = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  status: AccessRow["status"];
  trialEndsAt: string | null;
  paidUntil: string | null;
  note: string | null;
  state: AccessState["kind"];
  allowed: boolean;
};

// La lista de cuentas para el panel está en server/admin.ts (paginación real en PostgreSQL, fase C4.3).

export type AccessAction =
  | { type: "activate"; days: number | null }
  | { type: "extend_trial"; days: number }
  | { type: "refund"; days: number }
  | { type: "suspend" }
  | { type: "note"; note: string };

const ACTION_NAME = (a: AccessAction): AuditAction =>
  a.type === "extend_trial" ? "extender_prueba" : a.type === "refund" ? "descontar_reembolso" : a.type === "suspend" ? "pausar" : a.type === "note" ? "editar_nota" : a.days == null ? "habilitar_sin_vencimiento" : "habilitar_dias";

/**
 * Cambia la habilitación de una cuenta y deja registro en app.admin_audit (fase E) en la misma transacción.
 * Si el cambio falla, se registra el intento con resultado «error». La nota libre nunca va al registro.
 */
export async function changeAccess(userId: string, action: AccessAction, by: AuditActor) {
  const name = ACTION_NAME(action);
  const days = action.type === "activate" || action.type === "extend_trial" || action.type === "refund" ? action.days : undefined;
  let before: Row;
  try {
    before = await ensureRow(userId);
  } catch (e) {
    await recordAdminAction({ actor: by, action: name, target: userId, result: "error", detail: { motivo: "cuenta_no_encontrada", dias: days } }).catch(() => {});
    throw e;
  }
  const c = await db().connect();
  try {
    await c.query("begin");
    let after: { status: string; paid_until: Date | null; trial_ends_at?: Date | null } | undefined;
    if (action.type === "refund") {
      // Reembolso: se descuentan los días comprados del vencimiento pagado (nunca antes de hoy). Una cuenta «sin
      // vencimiento» (habilitada a mano) no se toca: ese caso lo revisa la administración.
      const now = Date.now();
      const cur = before.paid_until ? before.paid_until.getTime() : null;
      const until = cur == null ? null : new Date(Math.max(now, cur - action.days * 86_400_000));
      after = (
        await c.query(
          "update app.account_access set paid_until = coalesce($2, paid_until), updated_at = now(), updated_by = $3 where user_id = $1 returning status, paid_until",
          [userId, until, by.label],
        )
      ).rows[0];
    } else if (action.type === "extend_trial") {
      // Beta: extensión manual excepcional. Suma días desde el fin vigente de la prueba o desde hoy si ya terminó.
      // Una cuenta pausada sigue pausada (la extensión no la reactiva).
      const until = extendPaid(before.trial_ends_at, action.days);
      after = (
        await c.query(
          "update app.account_access set trial_ends_at = $2, updated_at = now(), updated_by = $3 where user_id = $1 returning status, paid_until, trial_ends_at",
          [userId, until, by.label],
        )
      ).rows[0];
    } else if (action.type === "activate") {
      const paid = action.days == null ? null : extendPaid(before.status === "active" ? before.paid_until : null, action.days);
      after = (
        await c.query(
          "update app.account_access set status = 'active', paid_until = $2, updated_at = now(), updated_by = $3 where user_id = $1 returning status, paid_until",
          [userId, paid, by.label],
        )
      ).rows[0];
    } else if (action.type === "suspend") {
      after = (
        await c.query(
          "update app.account_access set status = 'suspended', updated_at = now(), updated_by = $2 where user_id = $1 returning status, paid_until",
          [userId, by.label],
        )
      ).rows[0];
    } else {
      after = (
        await c.query("update app.account_access set note = $2, updated_at = now(), updated_by = $3 where user_id = $1 returning status, paid_until", [
          userId,
          action.note.slice(0, 200) || null,
          by.label,
        ])
      ).rows[0];
    }
    await recordAdminAction(
      {
        actor: by,
        action: name,
        target: userId,
        result: after ? "ok" : "error",
        detail: {
          estado_antes: before.status,
          estado_despues: after?.status ?? null,
          vence_antes: before.paid_until,
          vence_despues: after?.paid_until ?? null,
          prueba_antes: action.type === "extend_trial" ? before.trial_ends_at : undefined,
          prueba_despues: action.type === "extend_trial" ? (after?.trial_ends_at ?? null) : undefined,
          dias: days,
          nota_cambiada: action.type === "note" ? true : undefined,
        },
      },
      c,
    );
    await c.query("commit");
  } catch (e) {
    await c.query("rollback").catch(() => {});
    await recordAdminAction({ actor: by, action: name, target: userId, result: "error", detail: { estado_antes: before.status, dias: days } }).catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
