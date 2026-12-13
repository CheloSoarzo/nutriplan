// Fase C1 contra PostgreSQL real: catálogo importado, preferencias, favoritos e historial de búsqueda.
// Se ejecuta con TEST_DATABASE_URL (rol dueño sin superusuario; la app corre como eat4fun_app con RLS forzado).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { localDate } from "@/core/dates";

const url = process.env.TEST_DATABASE_URL;
const suite = url ? describe : describe.skip;
const TODAY = localDate();

suite("fase C1 (PostgreSQL)", () => {
  const A = `c1_a_${Date.now()}`;
  const B = `c1_b_${Date.now()}`;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const { db } = await import("./db");
    for (const id of [A, B]) await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [id]);
  });
  afterAll(async () => {
    const { db, closeDb } = await import("./db");
    await db().query(`delete from "user" where id = any($1)`, [[A, B]]);
    await closeDb();
    delete process.env.DATABASE_URL;
  });

  it("el catálogo está en PostgreSQL con trazabilidad y la reimportación es incremental", async () => {
    const { db } = await import("./db");
    const n = await db().query<{ n: number; usda: number; fdc: number }>(
      `select count(*)::int as n, count(*) filter (where verification = 'fuente_oficial')::int as usda,
              count(distinct (source->>'fdcId'))::int as fdc from app.food where active`,
    );
    expect(n.rows[0].n).toBeGreaterThanOrEqual(500);
    expect(n.rows[0].fdc).toBe(n.rows[0].usda);
    // @ts-expect-error módulo .mjs sin tipos (script de operación)
    const { importCatalog } = await import("../../scripts/catalog-import.mjs");
    const c = await db().connect();
    try {
      const again = await importCatalog(c);
      expect(again).toMatchObject({ inserted: 0, updated: 0, deactivated: 0 });
      expect(again.unchanged).toBe(n.rows[0].n);
    } finally {
      c.release();
    }
    // La app lee el catálogo desde la base (sin consultas externas) y no convierte lo desconocido en cero.
    const { loadCatalog, resetCatalogCache, getCatalogFood } = await import("./catalog");
    resetCatalogCache();
    expect((await loadCatalog()).from).toBe("postgres");
    expect((await getCatalogFood("aceite_palta"))!.per100.sugars).toBeNull();
  });

  it("el rol de la app no puede escribir el catálogo", async () => {
    const { asUser } = await import("./db");
    await expect(asUser(A, (c) => c.query("update app.food set name = 'x' where id = 'palta'"))).rejects.toThrow(/permission denied/);
  });

  it("preferencias: guardar, versión, conflicto entre dispositivos y aislamiento entre cuentas", async () => {
    const { savePreferences, getPreferences, PreferenceConflict } = await import("./preferences");
    const p1 = await savePreferences(A, [{ kind: "alergia", itemType: "alergeno", itemId: "mani", label: "maní" }], 0);
    expect(p1.version).toBe(1);
    expect(p1.items).toHaveLength(1);
    // Otro dispositivo con la versión vieja no pisa lo guardado.
    await expect(savePreferences(A, [], 0)).rejects.toBeInstanceOf(PreferenceConflict);
    expect((await getPreferences(A)).items).toHaveLength(1);
    // B no ve ni toca las de A.
    expect((await getPreferences(B)).items).toEqual([]);
    expect((await getPreferences(B)).version).toBe(0);
    const p2 = await savePreferences(A, [{ kind: "alergia", itemType: "ninguno", itemId: "ninguno", label: null }], 1);
    expect(p2.version).toBe(2);
    expect(p2.items).toEqual([{ kind: "alergia", itemType: "ninguno", itemId: "ninguno", label: null }]);
  });

  it("preferencias: dos guardados simultáneos con la misma versión → uno gana y el otro recibe conflicto", async () => {
    const { savePreferences } = await import("./preferences");
    const results = await Promise.allSettled([
      savePreferences(B, [{ kind: "no_gusta", itemType: "alimento", itemId: "betarraga", label: null }], 0),
      savePreferences(B, [{ kind: "encanta", itemType: "alimento", itemId: "palta", label: null }], 0),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  });

  it("las preferencias guardadas llegan a las reglas del plan en el servidor", async () => {
    const { savePreferences, getPreferences } = await import("./preferences");
    const v = (await getPreferences(A)).version;
    await savePreferences(A, [{ kind: "alergia", itemType: "alimento", itemId: "palta", label: null }], v);
    const { asUser } = await import("./db");
    const { loadPlanContext } = await import("./meals");
    const ctx = await asUser(A, (c) => loadPlanContext(c, TODAY));
    expect(ctx.rules.blocked.palta).toBeDefined();
    expect(ctx.rules.blocked.completo_italiano).toBeDefined();
  });

  it("favoritos: idempotentes, con versión y aislados", async () => {
    const { addFavorite, listFavorites, updateFavorite, removeFavorite, FavoriteError } = await import("./favorites");
    const f1 = await addFavorite(A, { kind: "alimento", ref: "catalog:palta" });
    const f2 = await addFavorite(A, { kind: "alimento", ref: "catalog:palta" });
    expect(f1.duplicate).toBe(false);
    expect(f2.duplicate).toBe(true);
    expect(f2.favorite.id).toBe(f1.favorite.id);
    const items = [
      { ref: "catalog:huevo", quantity: 2, unit: "unidad" as const },
      { ref: "catalog:marraqueta", quantity: 1, unit: "unidad" as const },
    ];
    const m1 = await addFavorite(A, { kind: "comida", name: "Desayuno de siempre", slot: "desayuno", items });
    // Doble toque: misma comida → la misma, sin duplicar.
    const m2 = await addFavorite(A, { kind: "comida", name: "desayuno de siempre", slot: "desayuno", items });
    expect(m2.duplicate).toBe(true);
    // Mismo nombre con otros alimentos → conflicto (no se pisa).
    await expect(addFavorite(A, { kind: "comida", name: "Desayuno de siempre", slot: null, items: items.slice(0, 1) })).rejects.toBeInstanceOf(FavoriteError);
    // Un alimento inexistente no se acepta.
    await expect(addFavorite(A, { kind: "comida", name: "Otra", slot: null, items: [{ ref: "catalog:no_existe", quantity: 1, unit: "g" }] })).rejects.toBeInstanceOf(FavoriteError);
    // Versión: editar con una versión vieja falla.
    const up = await updateFavorite(A, m1.favorite.id, 1, { name: "Desayuno habitual" });
    expect(up.version).toBe(2);
    await expect(updateFavorite(A, m1.favorite.id, 1, { name: "Otro nombre" })).rejects.toMatchObject({ status: 409 });
    // B no ve ni borra los de A.
    expect(await listFavorites(B)).toEqual([]);
    expect(await removeFavorite(B, { id: m1.favorite.id })).toBe(false);
    await expect(updateFavorite(B, m1.favorite.id, 2, { name: "x" })).rejects.toMatchObject({ status: 404 });
    expect((await listFavorites(A)).map((f) => f.name).sort()).toEqual(["Desayuno habitual", "Palta"]);
  });

  it("buscador: favoritos primero, historial de las últimas 30 búsquedas y aislado por cuenta", async () => {
    const { searchFoods, rememberSearch, clearSearches } = await import("./foods");
    const empty = await searchFoods(A, "");
    expect(empty.favorites.map((f) => f.ref)).toContain("catalog:palta");
    for (let i = 0; i < 35; i++) await rememberSearch(A, `busqueda ${i}`, null);
    const { asUser } = await import("./db");
    expect(await asUser(A, async (c) => (await c.query("select count(*)::int as n from app.food_search")).rows[0].n)).toBe(30);
    expect(await asUser(B, async (c) => (await c.query("select count(*)::int as n from app.food_search")).rows[0].n)).toBe(0);
    expect((await searchFoods(A, "")).recent[0]).toBe("busqueda 34");
    await clearSearches(A);
    expect((await searchFoods(A, "")).recent).toEqual([]);
    // Sin conexión externa ni IA: la búsqueda es local y tolera errores de tipeo.
    expect((await searchFoods(A, "marraketa")).results[0].ref).toBe("catalog:marraqueta");
  });

  it("exportación v3 incluye preferencias y favoritos; eliminar la cuenta borra todo en cascada", async () => {
    const { exportAccount, deleteAccount } = await import("./account");
    const e = await exportAccount(A);
    expect(e.formato).toBe("eat4fun-exportacion-v3");
    expect(e.preferencias_alimentarias.length).toBeGreaterThan(0);
    expect(e.favoritos.length).toBe(2);
    const { db } = await import("./db");
    const tmp = `c1_tmp_${Date.now()}`;
    await db().query(`insert into "user" (id, name, email, "emailVerified") values ($1, $1, $1 || '@ejemplo.cl', true)`, [tmp]);
    const { savePreferences } = await import("./preferences");
    const { addFavorite } = await import("./favorites");
    await savePreferences(tmp, [{ kind: "alergia", itemType: "alergeno", itemId: "mani", label: null }], 0);
    await addFavorite(tmp, { kind: "alimento", ref: "catalog:palta" });
    expect(await deleteAccount(tmp)).toBe(true);
    const left = await db().query(
      `select (select count(*) from app.food_preference where user_id = $1) + (select count(*) from app.favorite where user_id = $1)
            + (select count(*) from app.preference_version where user_id = $1) as n`,
      [tmp],
    );
    expect(Number(left.rows[0].n)).toBe(0);
  });
});
