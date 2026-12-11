// Habilitación de cuentas en la base de datos (pago presencial). La regla vive en core/access.ts.
import { accessMode, accessState, extendPaid, initialAccess, trialDays, type AccessRow, type AccessState } from "@/core/access";
import { db } from "./db";
import { isAdmin, type CurrentUser } from "./auth";
import { privateJson } from "./session";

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

export async function listAccounts(): Promise<AccountListItem[]> {
  const pool = db();
  const users = await pool.query<{ id: string; name: string; email: string; createdAt: Date }>(
    'select id, name, email, "createdAt" from "user" order by "createdAt" desc limit 500',
  );
  const out: AccountListItem[] = [];
  for (const u of users.rows) {
    const r = await ensureRow(u.id);
    const s = accessState(r, { admin: isAdmin({ id: u.id, email: u.email, name: u.name }), mode: accessMode() });
    out.push({
      id: u.id,
      name: u.name,
      email: u.email,
      createdAt: u.createdAt.toISOString(),
      status: r.status,
      trialEndsAt: r.trial_ends_at?.toISOString() ?? null,
      paidUntil: r.paid_until?.toISOString() ?? null,
      note: r.note,
      state: s.kind,
      allowed: s.allowed,
    });
  }
  return out;
}

export type AccessAction =
  | { type: "activate"; days: number | null }
  | { type: "suspend" }
  | { type: "note"; note: string };

export async function changeAccess(userId: string, action: AccessAction, by: string) {
  const r = await ensureRow(userId);
  const pool = db();
  if (action.type === "activate") {
    const paid = action.days == null ? null : extendPaid(r.status === "active" ? r.paid_until : null, action.days);
    await pool.query(
      "update app.account_access set status = 'active', paid_until = $2, updated_at = now(), updated_by = $3 where user_id = $1",
      [userId, paid, by],
    );
  } else if (action.type === "suspend") {
    await pool.query(
      "update app.account_access set status = 'suspended', updated_at = now(), updated_by = $2 where user_id = $1",
      [userId, by],
    );
  } else {
    await pool.query("update app.account_access set note = $2, updated_at = now(), updated_by = $3 where user_id = $1", [
      userId,
      action.note.slice(0, 200) || null,
      by,
    ]);
  }
}
