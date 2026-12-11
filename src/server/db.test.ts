// Pruebas contra PostgreSQL real (RLS y Better Auth). Se ejecutan si existe TEST_DATABASE_URL, por ejemplo:
// TEST_DATABASE_URL=postgres://eat4fun:eat4fun_dev@127.0.0.1:5432/eat4fun npm test
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("PostgreSQL con RLS y Better Auth", () => {
  const A = `rls_a_${Date.now()}`;
  const B = `rls_b_${Date.now()}`;
  let dir = "";
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    dir = mkdtempSync(path.join(tmpdir(), "e4f-db-"));
    process.env.E4F_DATA_DIR = dir;
    const { db } = await import("./db");
    for (const id of [A, B])
      await db().query(
        `insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`,
        [id],
      );
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [[A, B]]);
    await db().query(`delete from "user" where email like 'magic_%@ejemplo.cl'`);
    await closeDb();
    rmSync(dir, { recursive: true, force: true });
    delete process.env.DATABASE_URL;
  });

  it("cada persona ve y borra solo lo suyo", async () => {
    const { pgStore } = await import("./pg-store");
    await pgStore.setMemory(A, [
      { id: "m1", kind: "evita", text: "salmon", createdAt: new Date().toISOString() },
    ]);
    await pgStore.setConversation(A, [
      { role: "user", content: "hola", at: new Date().toISOString() },
    ]);
    expect((await pgStore.getMemory(A)).map((m) => m.text)).toEqual(["salmon"]);
    expect(await pgStore.getMemory(B)).toEqual([]);
    expect(await pgStore.getConversation(B)).toEqual([]);
    // B "borra todo": no toca lo de A.
    await pgStore.clearUser(B);
    expect(await pgStore.getMemory(A)).toHaveLength(1);
  });

  it("la base rechaza escribir a nombre de otra persona y sin usuario no ve nada", async () => {
    const { asUser, db } = await import("./db");
    await expect(
      asUser(B, (c) =>
        c.query(
          "insert into app.memory_item (id, user_id, kind, text) values ('x', $1, 'evita', 'pescado')",
          [A],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    const c = await db().connect();
    try {
      await c.query("begin");
      await c.query("set local role eat4fun_app");
      const r = await c.query("select count(*)::int as n from app.memory_item");
      expect(r.rows[0].n).toBe(0);
      await c.query("rollback");
    } finally {
      c.release();
    }
  });

  it("consumo de IA: cada persona ve solo lo suyo; el panel ve el total sin contenido", async () => {
    const { recordMetric, readMetrics } = await import("./metrics");
    const { asUser } = await import("./db");
    const stats = {
      provider: "gemini",
      model: "gemini-3.1-flash-lite",
      mode: "ia" as const,
      calls: 1,
      promptTokens: 1000,
      completionTokens: 100,
      latencyMs: 500,
      tools: ["responder"],
      structured: true,
    };
    await recordMetric(A, stats);
    await recordMetric(B, stats);
    const seenByB = await asUser(B, async (c) =>
      (await c.query("select user_id from app.ai_usage")).rows.map((r) => r.user_id),
    );
    expect(seenByB.every((u) => u === B)).toBe(true);
    const all = await readMetrics();
    expect(all.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(all)).not.toContain(A);
  });

  it("enlace mágico: crea la cuenta, entrega una sesión y el servidor reconoce a la persona", async () => {
    const { getAuth, currentUser } = await import("./auth");
    const { devMails } = await import("./mail");
    const email = `magic_${Date.now()}@ejemplo.cl`;
    const auth = getAuth();
    await auth.api.signInMagicLink({
      body: { email, callbackURL: "/hoy" },
      headers: new Headers({ origin: "http://localhost:3000" }),
    });
    const mail = (await devMails()).find((m) => m.to === email);
    expect(mail?.url).toMatch(/\/api\/auth\/magic-link\/verify\?token=/);
    const res = await auth.handler(new Request(mail!.url));
    expect([200, 302]).toContain(res.status);
    const cookie = res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    const user = await currentUser(new Headers({ cookie }));
    expect(user?.email).toBe(email);
    // El mismo enlace no sirve dos veces.
    const again = await auth.handler(new Request(mail!.url));
    const again2 = again.headers.get("location") ?? "";
    expect(again2).toMatch(/error/i);
    expect(await currentUser(new Headers())).toBeNull();
  });
});
