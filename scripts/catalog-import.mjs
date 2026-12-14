// Importa db/catalog/catalogo.json a app.food de forma incremental: agrega lo nuevo, actualiza solo lo que cambió
// (por hash de contenido) y desactiva lo que ya no viene (no borra: el diario guarda su propia copia de valores).
// Lo llama npm run db:migrate al final; también se puede correr solo: npm run catalog:import
import { readFileSync, existsSync } from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function importCatalog(client, file = path.resolve("db/catalog/catalogo.json")) {
  if (!existsSync(file)) return null;
  const catalog = JSON.parse(readFileSync(file, "utf8"));
  const current = new Map((await client.query("select id, content_hash, active from app.food")).rows.map((r) => [r.id, r]));
  let inserted = 0, updated = 0, unchanged = 0;
  await client.query("begin");
  try {
    const hashOf = (f) => crypto.createHash("sha256").update(JSON.stringify(f)).digest("hex").slice(0, 32);
    // Si una corrección reasigna un id de USDA entre dos alimentos (p. ej. lechuga costina ↔ tipo iceberg), el índice
    // único por fdcId fallaría a mitad del lote: primero se quita el fdcId de las filas que cambian y luego se escriben.
    const changing = catalog.foods.filter((f) => current.has(f.id) && current.get(f.id).content_hash !== hashOf(f)).map((f) => f.id);
    if (changing.length) await client.query("update app.food set source = source - 'fdcId' where id = any($1::text[])", [changing]);
    for (const f of catalog.foods) {
      const hash = hashOf(f);
      const prev = current.get(f.id);
      current.delete(f.id);
      if (prev && prev.content_hash === hash && prev.active) {
        unchanged++;
        continue;
      }
      await client.query(
        `insert into app.food (id, name, source_name, synonyms, category, subcategory, state, basis, density, per100, kcal_source,
           kcal_atwater, portions, ingredients, yield_g, assumptions, allergens, source, verification, planning_ok, hidden, active,
           content_hash, catalog_version, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,true,$22,$23,$24)
         on conflict (id) do update set name = excluded.name, source_name = excluded.source_name, synonyms = excluded.synonyms,
           category = excluded.category, subcategory = excluded.subcategory, state = excluded.state, basis = excluded.basis,
           density = excluded.density, per100 = excluded.per100, kcal_source = excluded.kcal_source, kcal_atwater = excluded.kcal_atwater,
           portions = excluded.portions, ingredients = excluded.ingredients, yield_g = excluded.yield_g, assumptions = excluded.assumptions,
           allergens = excluded.allergens, source = excluded.source, verification = excluded.verification, planning_ok = excluded.planning_ok,
           hidden = excluded.hidden, active = true, content_hash = excluded.content_hash, catalog_version = excluded.catalog_version,
           updated_at = excluded.updated_at`,
        [
          f.id, f.name, f.sourceName, f.synonyms, f.category, f.subcategory, f.state, f.basis, f.density ? JSON.stringify(f.density) : null,
          JSON.stringify(f.per100), f.kcalSource, f.kcalAtwater, JSON.stringify(f.portions), f.ingredients ? JSON.stringify(f.ingredients) : null,
          f.yieldG ?? null, f.assumptions ?? null, JSON.stringify(f.allergens), JSON.stringify(f.source), f.verification, f.planningOk,
          !!f.hidden, hash, catalog.version, f.updatedAt,
        ],
      );
      if (prev) updated++;
      else inserted++;
    }
    const gone = [...current.values()].filter((r) => r.active).map((r) => r.id);
    if (gone.length) await client.query("update app.food set active = false where id = any($1::text[])", [gone]);
    const counts = { inserted, updated, deactivated: gone.length, unchanged };
    if (inserted || updated || gone.length)
      await client.query(
        "insert into app.catalog_import (catalog_version, sources, inserted, updated, deactivated, unchanged) values ($1, $2, $3, $4, $5, $6)",
        [catalog.version, JSON.stringify(catalog.sources), inserted, updated, gone.length, unchanged],
      );
    await client.query("commit");
    return { version: catalog.version, ...counts };
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: pg } = await import("pg");
  for (const line of existsSync(".env.local") ? readFileSync(".env.local", "utf8").split("\n") : []) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  if (!process.env.DATABASE_URL) {
    console.error("Falta DATABASE_URL.");
    process.exit(1);
  }
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const r = await importCatalog(client);
    console.log(r ? `Catálogo ${r.version}: ${r.inserted} nuevos, ${r.updated} actualizados, ${r.deactivated} desactivados, ${r.unchanged} sin cambios.` : "No hay db/catalog/catalogo.json.");
  } finally {
    await client.end();
  }
}
