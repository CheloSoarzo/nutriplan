// Aplica en orden las migraciones SQL de db/migrations que falten. Uso: npm run db:migrate
// Lee DATABASE_URL de .env.local (o del entorno). Sin dependencias extra: usa pg.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { importCatalog } from "./catalog-import.mjs";

function loadEnv(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv(path.resolve(".env.local"));
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Falta DATABASE_URL en .env.local (ver .env.example).");
  process.exit(1);
}
const dir = path.resolve("db/migrations");
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await client.query("select name from schema_migrations")).rows.map((r) => r.name));
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    await client.query("begin");
    try {
      await client.query(readFileSync(path.join(dir, file), "utf8"));
      await client.query("insert into schema_migrations (name) values ($1)", [file]);
      await client.query("commit");
      console.log(`aplicada ${file}`);
    } catch (e) {
      await client.query("rollback");
      console.error(`falló ${file}: ${e.message}`);
      process.exit(1);
    }
  }
  console.log("Base de datos al día.");
  // Catálogo nutricional (fase C): importación incremental, solo si la tabla existe.
  if ((await client.query("select to_regclass('app.food') as t")).rows[0].t) {
    const r = await importCatalog(client);
    if (r) console.log(`Catálogo ${r.version}: ${r.inserted} nuevos, ${r.updated} actualizados, ${r.deactivated} desactivados, ${r.unchanged} sin cambios.`);
  }
} finally {
  await client.end();
}
