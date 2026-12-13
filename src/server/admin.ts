// Panel de administración (fase C4.3): lista de cuentas con paginación real en PostgreSQL, búsqueda, filtros,
// orden y totales reales. No carga todas las cuentas en memoria ni crea filas por cada cuenta listada (el estado de
// quien aún no tiene fila de habilitación se calcula en SQL con la misma regla de core/access.ts).
// Solo datos de administración: nada de diarios, conversaciones, peso ni salud.
import { accessMode, trialDays, type AccessState } from "@/core/access";
import { usdToClp } from "@/ai/pricing";
import { adminList } from "./admin-list";
import { db } from "./db";

export const ACCOUNT_STATES = ["todas", "con_acceso", "sin_acceso", "prueba", "pagada", "sin_vencimiento", "pausada", "vencida"] as const;
export const ACCOUNT_PLANS = ["todas", "sin_grupo", "grupo", "duo", "familia"] as const;
export const ACCOUNT_SORTS = ["recientes", "antiguas", "nombre", "correo"] as const;
export type AccountQuery = {
  q?: string;
  state?: (typeof ACCOUNT_STATES)[number];
  plan?: (typeof ACCOUNT_PLANS)[number];
  from?: string;
  to?: string;
  sort?: (typeof ACCOUNT_SORTS)[number];
  page?: number;
  pageSize?: number;
};
export type AdminAccount = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  status: "trial" | "active" | "suspended";
  trialEndsAt: string | null;
  paidUntil: string | null;
  note: string | null;
  state: AccessState["kind"];
  allowed: boolean;
  group: { name: string; tier: string; role: string; members: number } | null;
  ai: { answers: number; usdMonth: number; clpMonth: number };
};
export type AccountPage = {
  items: AdminAccount[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
  query: Required<Omit<AccountQuery, "from" | "to">> & { from: string | null; to: string | null };
  ms: number;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const pick = <T extends readonly string[]>(list: T, v: unknown, def: T[number]): T[number] => (list.includes(v as string) ? (v as T[number]) : def);

export function normalizeQuery(x: Record<string, unknown>): AccountPage["query"] {
  const page = Math.max(1, Math.min(100_000, Math.floor(Number(x.page) || 1)));
  const pageSize = Math.max(10, Math.min(100, Math.floor(Number(x.pageSize) || 25)));
  return {
    q: typeof x.q === "string" ? x.q.trim().toLowerCase().slice(0, 80) : "",
    state: pick(ACCOUNT_STATES, x.state, "todas"),
    plan: pick(ACCOUNT_PLANS, x.plan, "todas"),
    from: typeof x.from === "string" && ISO.test(x.from) ? x.from : null,
    to: typeof x.to === "string" && ISO.test(x.to) ? x.to : null,
    sort: pick(ACCOUNT_SORTS, x.sort, "recientes"),
    page,
    pageSize,
  };
}

function adminLists(env = process.env) {
  // Misma lista que isAdmin (fase E1): un dominio de correo público nunca marca a nadie como administración.
  const all = adminList(env);
  return { exact: all.filter((x) => !x.startsWith("@")), domains: all.filter((x) => x.startsWith("@")) };
}

// Estado de habilitación en SQL (mismo orden de reglas que accessState en core/access.ts).
const STATE_SQL = `case
  when lower(u.email) = any($1::text[]) or exists (select 1 from unnest($2::text[]) d where lower(u.email) like '%' || d) then 'admin'
  when a.status = 'suspended' then 'suspended'
  when a.status = 'active' and a.paid_until is null then 'active'
  when a.status = 'active' and a.paid_until > now() then 'paid'
  when a.status = 'active' then 'paid_over'
  when $3 = 'open' then 'open'
  when coalesce(a.trial_ends_at, case when $3 = 'trial' then u."createdAt" + make_interval(days => $4) else u."createdAt" end) > now() then 'trial'
  when $3 = 'closed' then 'pending'
  else 'trial_over' end`;

const STATE_FILTER: Record<string, string> = {
  todas: "true",
  con_acceso: "state in ('admin','open','trial','paid','active')",
  sin_acceso: "state in ('pending','trial_over','paid_over','suspended')",
  prueba: "state = 'trial'",
  pagada: "state = 'paid'",
  sin_vencimiento: "state = 'active'",
  pausada: "state = 'suspended'",
  vencida: "state in ('trial_over','paid_over','pending')",
};
const PLAN_FILTER: Record<string, string> = {
  todas: "true",
  sin_grupo: "household_id is null",
  grupo: "household_id is not null",
  duo: "tier = 'duo'",
  familia: "tier = 'familia'",
};
const ORDER: Record<string, string> = {
  recientes: 'created_at desc, id',
  antiguas: 'created_at asc, id',
  nombre: "lower(name) asc, id",
  correo: "lower(email) asc, id",
};

export async function listAccountsPage(input: Record<string, unknown> = {}): Promise<AccountPage> {
  const t0 = Date.now();
  const q = normalizeQuery(input);
  const { exact, domains } = adminLists();
  const params: unknown[] = [exact, domains, accessMode(), trialDays()];
  const where: string[] = [STATE_FILTER[q.state], PLAN_FILTER[q.plan]];
  if (q.q) {
    params.push(q.q);
    where.push(`(strpos(lower(email), $${params.length}) > 0 or strpos(lower(name), $${params.length}) > 0)`);
  }
  if (q.from) {
    params.push(q.from);
    where.push(`created_at >= ($${params.length}::date)::timestamptz`);
  }
  if (q.to) {
    params.push(q.to);
    where.push(`created_at < ($${params.length}::date + 1)::timestamptz`);
  }
  params.push(q.pageSize, (q.page - 1) * q.pageSize);
  const sql = `
    with base as (
      select u.id, u.name, u.email, u."createdAt" as created_at, coalesce(a.status, 'trial') as status,
             coalesce(a.trial_ends_at, case when $3 = 'trial' then u."createdAt" + make_interval(days => $4) else u."createdAt" end) as trial_ends_at,
             a.paid_until, a.note, ${STATE_SQL} as state,
             m.household_id, m.role, h.name as household_name, h.tier
        from "user" u
        left join app.account_access a on a.user_id = u.id
        left join app.household_member m on m.user_id = u.id and m.status = 'activo'
        left join app.household h on h.id = m.household_id
    )
    select *, count(*) over () as total from base
     where ${where.join(" and ")}
     order by ${ORDER[q.sort]}
     limit $${params.length - 1} offset $${params.length}`;
  const pool = db();
  const r = await pool.query<{
    id: string;
    name: string;
    email: string;
    created_at: Date;
    status: AdminAccount["status"];
    trial_ends_at: Date | null;
    paid_until: Date | null;
    note: string | null;
    state: AccessState["kind"];
    household_id: string | null;
    role: string | null;
    household_name: string | null;
    tier: string | null;
    total: string;
  }>(sql, params);
  const ids = r.rows.map((x) => x.id);
  const hids = [...new Set(r.rows.map((x) => x.household_id).filter((x): x is string => !!x))];
  const [members, ai] = await Promise.all([
    hids.length
      ? pool.query<{ household_id: string; n: string }>("select household_id, count(*) as n from app.household_member where status = 'activo' and household_id = any($1) group by household_id", [hids])
      : Promise.resolve({ rows: [] as { household_id: string; n: string }[] }),
    ids.length
      ? pool.query<{ user_id: string; n: string; usd: string | null }>(
          `select user_id, count(*) as n, sum(coalesce((line->>'costUsd')::numeric, 0)) as usd from app.ai_usage
            where user_id = any($1) and at >= date_trunc('month', now() at time zone 'America/Santiago') at time zone 'America/Santiago'
            group by user_id`,
          [ids],
        )
      : Promise.resolve({ rows: [] as { user_id: string; n: string; usd: string | null }[] }),
  ]);
  const mem = new Map(members.rows.map((m) => [m.household_id, Number(m.n)]));
  const use = new Map(ai.rows.map((u) => [u.user_id, u]));
  const rate = usdToClp();
  const total = Number(r.rows[0]?.total ?? 0);
  return {
    items: r.rows.map((x) => {
      const u = use.get(x.id);
      const usd = Number(u?.usd ?? 0);
      return {
        id: x.id,
        name: x.name,
        email: x.email,
        createdAt: x.created_at.toISOString(),
        status: x.status,
        trialEndsAt: x.trial_ends_at?.toISOString() ?? null,
        paidUntil: x.paid_until?.toISOString() ?? null,
        note: x.note,
        state: x.state,
        allowed: ["admin", "open", "trial", "paid", "active"].includes(x.state),
        group: x.household_id ? { name: x.household_name ?? "", tier: x.tier ?? "", role: x.role ?? "", members: mem.get(x.household_id) ?? 0 } : null,
        ai: { answers: Number(u?.n ?? 0), usdMonth: Math.round(usd * 10000) / 10000, clpMonth: Math.round(usd * rate) },
      };
    }),
    total,
    page: q.page,
    pageSize: q.pageSize,
    pages: Math.max(1, Math.ceil(total / q.pageSize)),
    query: q,
    ms: Date.now() - t0,
  };
}

/** Totales reales para el encabezado del panel (consultas agregadas, sin traer filas). */
export async function adminTotals() {
  const { exact, domains } = adminLists();
  const pool = db();
  const [acc, groups, events] = await Promise.all([
    pool.query<{ total: string; allowed: string; blocked: string; trial: string; paid: string; suspended: string }>(
      `with s as (select ${STATE_SQL} as state from "user" u left join app.account_access a on a.user_id = u.id)
       select count(*) as total,
              count(*) filter (where state in ('admin','open','trial','paid','active')) as allowed,
              count(*) filter (where state in ('pending','trial_over','paid_over','suspended')) as blocked,
              count(*) filter (where state = 'trial') as trial,
              count(*) filter (where state in ('paid','active')) as paid,
              count(*) filter (where state = 'suspended') as suspended
         from s`,
      [exact, domains, accessMode(), trialDays()],
    ),
    pool.query<{ groups: string; duo: string; familia: string; members: string; pending_invites: string }>(
      `select (select count(*) from app.household) as groups,
              (select count(*) from app.household where tier = 'duo') as duo,
              (select count(*) from app.household where tier = 'familia') as familia,
              (select count(*) from app.household_member where status = 'activo') as members,
              (select count(*) from app.household_invite where accepted_at is null and revoked_at is null and expires_at > now()) as pending_invites`,
    ),
    pool.query<{ kind: string; n: string; users: string }>(
      "select kind, count(*) as n, count(distinct user_hash) as users from app.product_event where at >= now() - interval '30 days' group by kind order by kind",
    ),
  ]);
  const a = acc.rows[0];
  const g = groups.rows[0];
  return {
    accounts: { total: Number(a.total), allowed: Number(a.allowed), blocked: Number(a.blocked), trial: Number(a.trial), paid: Number(a.paid), suspended: Number(a.suspended) },
    groups: { total: Number(g.groups), duo: Number(g.duo), familia: Number(g.familia), members: Number(g.members), pendingInvites: Number(g.pending_invites) },
    events30d: events.rows.map((e) => ({ kind: e.kind, count: Number(e.n), users: Number(e.users) })),
    subscriptions: { active: 0, note: "Sin cobros activos: las suscripciones reales se mostrarán cuando se habiliten." },
  };
}
