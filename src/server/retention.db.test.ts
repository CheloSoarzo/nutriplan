// Fase E1 (SEG-16): db/ops/retencion.sql borra solo datos técnicos vencidos y nunca datos de la persona.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const R = `test_ret_${Date.now()}`;
const days = (n: number) => new Date(Date.now() + n * 86_400_000);

suite("retención de datos técnicos (fase E1)", () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    const q = (s: string, p: unknown[]) => db().query(s, p);
    await q(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [R]);
    await q(`insert into app.user_state (user_id) values ($1) on conflict do nothing`, [R]).catch(() => {});
    await q(`insert into session (id, "expiresAt", token, "createdAt", "updatedAt", "userId") values ($1 || '_old', $2, $1 || '_t1', now(), now(), $1), ($1 || '_new', $3, $1 || '_t2', now(), now(), $1)`, [R, days(-2), days(5)]);
    await q(`insert into verification (id, identifier, value, "expiresAt", "createdAt", "updatedAt") values ($1 || '_v1', $1, 'x', $2, now(), now()), ($1 || '_v2', $1, 'y', $3, now(), now())`, [R, days(-1), days(1)]);
    await q(`insert into app.invite_attempt (user_id, at) values ($1, $2), ($1, now())`, [R, days(-2)]);
    await q(`insert into app.product_event (kind, at, user_hash) values ('test_ret', $1, $2), ('test_ret', now(), $2)`, [days(-401), R]);
    const h = await q(`insert into app.household (name, owner_id, capacity) values ('Retención', $1, 2) returning id`, [R]);
    await q(
      `insert into app.household_invite (household_id, channel, token_hash, created_at, expires_at, accepted_at)
       values ($1, 'enlace', $2, $4, $5, $5), ($1, 'enlace', $3, now(), $6, null)`,
      [h.rows[0].id, "a".repeat(63) + "1", "a".repeat(63) + "2", days(-45), days(-40), days(3)],
    );
  });

  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from app.household where owner_id = $1`, [R]);
    await db().query(`delete from app.product_event where kind = 'test_ret'`);
    await db().query(`delete from app.invite_attempt where user_id = $1`, [R]);
    await db().query(`delete from verification where identifier = $1`, [R]);
    await db().query(`delete from "user" where id = $1`, [R]);
    await closeDb();
  });

  it("borra lo vencido, conserva lo vigente y no toca la cuenta", async () => {
    const { db } = await import("./db");
    const sql = readFileSync("db/ops/retencion.sql", "utf8");
    await db().query(sql);
    const count = async (s: string) => Number((await db().query(s, [R])).rows[0].n);
    expect(await count(`select count(*) n from session where "userId" = $1`)).toBe(1);
    expect(await count(`select count(*) n from session where id = $1 || '_new'`)).toBe(1);
    expect(await count(`select count(*) n from verification where identifier = $1`)).toBe(1);
    expect(await count(`select count(*) n from app.invite_attempt where user_id = $1`)).toBe(1);
    expect(await count(`select count(*) n from app.product_event where user_hash = $1`)).toBe(1);
    expect(await count(`select count(*) n from app.household_invite i join app.household h on h.id = i.household_id where h.owner_id = $1`)).toBe(1);
    expect(await count(`select count(*) n from "user" where id = $1`)).toBe(1);
    expect(await count(`select count(*) n from app.household where owner_id = $1`)).toBe(1);
  });
});
