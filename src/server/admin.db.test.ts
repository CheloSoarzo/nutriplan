// Panel de administración con 10.000 cuentas SINTÉTICAS (fase C4.3), solo en una base local de pruebas: se niega
// a correr fuera de localhost. Las cuentas usan el dominio reservado .invalid y se borran al terminar.
// Mide paginación, búsqueda, filtros y totales; nunca carga todas las cuentas en memoria.
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const local = !!url && /@(127\.0\.0\.1|localhost)(:\d+)?\//.test(url);
const suite = local ? describe : describe.skip;
const N = 10_000;
const PREFIX = `syn${Date.now().toString(36)}`;

suite("panel de cuentas con 10.000 cuentas sintéticas", () => {
  const times: Record<string, number> = {};
  const timed = async <T,>(k: string, fn: () => Promise<T>) => {
    const t0 = performance.now();
    const r = await fn();
    times[k] = Math.round(performance.now() - t0);
    return r;
  };
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.ACCESS_MODE = "trial";
    const { db } = await import("./db");
    const pool = db();
    const t0 = performance.now();
    await pool.query(
      `insert into "user" (id, name, email, "emailVerified", "createdAt")
       select $1 || '_' || g, 'Sintética ' || g, $1 || '-' || g || '@sintetico.invalid', true, now() - (g % 400) * interval '1 day' - g * interval '1 second'
         from generate_series(1, $2) g`,
      [PREFIX, N],
    );
    // Un tercio con fila de habilitación (activas, pausadas, pagadas vencidas); el resto se calcula en SQL.
    await pool.query(
      `insert into app.account_access (user_id, status, trial_ends_at, paid_until)
       select $1 || '_' || g,
              case when g % 3 = 0 then 'active' when g % 3 = 1 then 'suspended' else 'trial' end,
              now() - interval '1 day',
              case when g % 9 = 0 then now() - interval '2 days' when g % 3 = 0 then now() + interval '20 days' else null end
         from generate_series(1, $2) g where g % 3 <> 2 or g % 7 = 0`,
      [PREFIX, N],
    );
    // 500 grupos dúo (2 personas) y 250 familia (4 personas), creados directo en la base de prueba.
    await pool.query(
      `with h as (
         insert into app.household (name, owner_id, tier, capacity)
         select 'Grupo ' || g, $1 || '_' || g, case when g <= 500 then 'duo' else 'familia' end, case when g <= 500 then 2 else 4 end
           from generate_series(1, 750) g returning id, owner_id, tier)
       insert into app.household_member (household_id, user_id, role, display_name)
       select h.id, $1 || '_' || (split_part(h.owner_id, '_', 2)::int + k * 1000), case when k = 0 then 'propietario' else 'integrante' end, 'P' || k
         from h, generate_series(0, 3) k where k < case when h.tier = 'duo' then 2 else 4 end`,
      [PREFIX],
    );
    times.seed = Math.round(performance.now() - t0);
    // Como haría autovacuum en producción tras una carga grande: estadísticas al día para el planificador.
    await pool.query('analyze "user"');
    await pool.query("analyze app.account_access");
    await pool.query("analyze app.household");
    await pool.query("analyze app.household_member");
  }, 120_000);
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query("delete from app.household where name like 'Grupo %' and owner_id like $1", [`${PREFIX}_%`]);
    await db().query(`delete from "user" where id like $1`, [`${PREFIX}_%`]);
    console.log(`[rendimiento admin] ${JSON.stringify(times)}`);
    await closeDb();
    delete process.env.DATABASE_URL;
  }, 120_000);

  it("pagina en el servidor con total real (más de 10.000)", { timeout: 30_000 }, async () => {
    const { listAccountsPage } = await import("./admin");
    const p1 = await timed("pagina1", () => listAccountsPage({ pageSize: 25 }));
    expect(p1.total).toBeGreaterThanOrEqual(N);
    expect(p1.items).toHaveLength(25);
    const last = await timed("ultima_pagina", () => listAccountsPage({ pageSize: 100, page: Math.ceil(p1.total / 100) }));
    expect(last.items.length).toBeGreaterThan(0);
    expect(new Set([...p1.items, ...last.items].map((x) => x.id)).size).toBe(p1.items.length + last.items.length);
    expect(times.pagina1).toBeLessThan(1500);
  });
  it("busca por correo y por nombre", async () => {
    const { listAccountsPage } = await import("./admin");
    const byEmail = await timed("buscar_correo", () => listAccountsPage({ q: `${PREFIX}-4242@` }));
    expect(byEmail.total).toBe(1);
    expect(byEmail.items[0].id).toBe(`${PREFIX}_4242`);
    const byName = await timed("buscar_nombre", () => listAccountsPage({ q: "sintética 999" }));
    expect(byName.items.map((x) => x.name)).toContain("Sintética 999");
  });
  it("filtra por estado, modalidad y fecha, y ordena", { timeout: 30_000 }, async () => {
    const { listAccountsPage } = await import("./admin");
    const { db } = await import("./db");
    const paused = await timed("filtro_pausada", () => listAccountsPage({ state: "pausada", q: PREFIX }));
    const real = Number((await db().query("select count(*) as n from app.account_access where status = 'suspended' and user_id like $1", [`${PREFIX}_%`])).rows[0].n);
    expect(paused.total).toBe(real);
    expect(paused.items.every((x) => x.state === "suspended")).toBe(true);
    const fam = await timed("filtro_familia", () => listAccountsPage({ plan: "familia", q: PREFIX }));
    expect(fam.total).toBe(250 * 4);
    expect(fam.items.every((x) => x.group?.tier === "familia" && x.group.members === 4)).toBe(true);
    const duo = await listAccountsPage({ plan: "duo", q: PREFIX });
    expect(duo.total).toBe(500 * 2);
    const today = new Date().toISOString().slice(0, 10);
    const recent = await timed("filtro_fecha", () => listAccountsPage({ from: today, q: PREFIX }));
    expect(recent.items.every((x) => x.createdAt.slice(0, 10) >= today || new Date(x.createdAt) >= new Date(`${today}T00:00:00Z`))).toBe(true);
    const byName = await timed("orden_nombre", () => listAccountsPage({ sort: "nombre", q: PREFIX, pageSize: 10 }));
    const names = byName.items.map((x) => x.name.toLowerCase());
    expect([...names].sort()).toEqual(names);
    // El estado calculado en SQL coincide con la regla de core/access.ts.
    const { accessState } = await import("@/core/access");
    const sample = await listAccountsPage({ q: PREFIX, pageSize: 100, page: 7 });
    const rows = (await db().query("select user_id, status, trial_ends_at, paid_until from app.account_access where user_id = any($1)", [sample.items.map((x) => x.id)])).rows as { user_id: string; status: "trial" | "active" | "suspended"; trial_ends_at: Date | null; paid_until: Date | null }[];
    for (const r of rows) expect(sample.items.find((x) => x.id === r.user_id)!.state).toBe(accessState(r, { mode: "trial" }).kind);
  });
  it("los totales cuentan todo sin traer filas y no crean filas por listar", async () => {
    const { adminTotals, listAccountsPage } = await import("./admin");
    const { db } = await import("./db");
    // Solo las cuentas de esta prueba: otros archivos crean cuentas en paralelo en la misma base (falla vista en CI).
    const before = Number((await db().query("select count(*) as n from app.account_access where user_id like $1", [`${PREFIX}%`])).rows[0].n);
    await listAccountsPage({ pageSize: 100 });
    const t = await timed("totales", () => adminTotals());
    expect(t.accounts.total).toBeGreaterThanOrEqual(N);
    expect(t.accounts.allowed + t.accounts.blocked).toBe(t.accounts.total);
    expect(t.groups.total).toBeGreaterThanOrEqual(750);
    expect(Number((await db().query("select count(*) as n from app.account_access where user_id like $1", [`${PREFIX}%`])).rows[0].n)).toBe(before);
  });
  it("el rol de cada persona no puede leer el panel", async () => {
    const { asUser } = await import("./db");
    await expect(asUser(`${PREFIX}_1`, (c) => c.query("select * from app.account_access"))).rejects.toThrow(/permission denied/);
    await expect(asUser(`${PREFIX}_1`, (c) => c.query("select * from app.product_event"))).rejects.toThrow(/permission denied/);
    // Solo ve su propio grupo.
    const r = await asUser(`${PREFIX}_1`, (c) => c.query("select count(*) as n from app.household"));
    expect(Number(r.rows[0].n)).toBeLessThanOrEqual(1);
  });
});
