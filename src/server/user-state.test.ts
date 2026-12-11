// Estado por persona: limpieza de entrada (siempre) y aislamiento RLS contra PostgreSQL real (si hay TEST_DATABASE_URL).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanState } from "./user-state";

describe("cleanState", () => {
  it("deja solo claves conocidas y rechaza tipos malos", () => {
    expect(cleanState({ trainings: [], body: { name: "A" }, otra: 1 })).toEqual({ trainings: [], body: { name: "A" } });
    expect(cleanState({ trainings: {} })).toBeNull();
    expect(cleanState({ body: [1] })).toBeNull();
    expect(cleanState([])).toBeNull();
    expect(cleanState({ body: null })).toEqual({ body: null });
  });
  it("rechaza estados demasiado grandes", () => {
    expect(cleanState({ trainings: ["x".repeat(300_000)] })).toBeNull();
  });
});

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;

suite("estado por persona en PostgreSQL", () => {
  const A = `st_a_${Date.now()}`;
  const B = `st_b_${Date.now()}`;
  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    for (const id of [A, B])
      await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [id]);
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [[A, B]]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("guarda, mezcla claves y no deja ver lo de otra persona", async () => {
    const { getState, patchState } = await import("./user-state");
    expect(await getState(A)).toEqual({});
    await patchState(A, { trainings: [{ id: "t1" }] });
    await patchState(A, { body: { name: "Ana" } });
    expect(await getState(A)).toEqual({ trainings: [{ id: "t1" }], body: { name: "Ana" } });
    expect(await getState(B)).toEqual({});
    await patchState(B, { trainings: [] });
    expect((await getState(A)).trainings).toEqual([{ id: "t1" }]);
  });
});
