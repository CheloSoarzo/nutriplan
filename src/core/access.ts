// Reglas de habilitación de cuentas (pago presencial). Puras y sin base de datos, para probarlas.
// ACCESS_MODE: "trial" (prueba gratis y luego activación), "closed" (todo nuevo espera activación),
// "open" (todos entran; solo se bloquea a quien se suspenda).
export type AccessMode = "trial" | "closed" | "open";
export type AccessStatus = "trial" | "active" | "suspended";

export type AccessRow = {
  status: AccessStatus;
  trial_ends_at: Date | null;
  paid_until: Date | null;
};

export type AccessState =
  | { allowed: true; kind: "admin" | "open" | "trial" | "paid" | "active"; until: Date | null }
  | { allowed: false; kind: "pending" | "trial_over" | "paid_over" | "suspended"; until: Date | null };

export function accessMode(env: Record<string, string | undefined> = process.env): AccessMode {
  const m = env.ACCESS_MODE;
  return m === "closed" || m === "open" ? m : "trial";
}

export function trialDays(env: Record<string, string | undefined> = process.env) {
  const n = Number(env.ACCESS_TRIAL_DAYS);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 14;
}

/** Fila inicial para una cuenta que aún no tiene registro de habilitación. */
export function initialAccess(createdAt: Date, mode: AccessMode, days: number): AccessRow {
  return {
    status: "trial",
    trial_ends_at: mode === "trial" ? new Date(createdAt.getTime() + days * 86_400_000) : createdAt,
    paid_until: null,
  };
}

export function accessState(
  row: AccessRow,
  { now = new Date(), admin = false, mode = "trial" as AccessMode } = {},
): AccessState {
  if (admin) return { allowed: true, kind: "admin", until: null };
  if (row.status === "suspended") return { allowed: false, kind: "suspended", until: null };
  if (row.status === "active") {
    if (!row.paid_until) return { allowed: true, kind: "active", until: null };
    if (row.paid_until > now) return { allowed: true, kind: "paid", until: row.paid_until };
    return { allowed: false, kind: "paid_over", until: row.paid_until };
  }
  if (mode === "open") return { allowed: true, kind: "open", until: null };
  if (row.trial_ends_at && row.trial_ends_at > now)
    return { allowed: true, kind: "trial", until: row.trial_ends_at };
  return mode === "closed"
    ? { allowed: false, kind: "pending", until: null }
    : { allowed: false, kind: "trial_over", until: row.trial_ends_at };
}

/** Suma días a la fecha de pago: si aún está vigente, extiende desde ahí; si no, desde hoy. */
export function extendPaid(current: Date | null, days: number, now = new Date()): Date {
  const base = current && current > now ? current : now;
  return new Date(base.getTime() + days * 86_400_000);
}
