-- Fase C1 (0.9.0): catálogo nutricional en PostgreSQL.
-- app.food guarda el catálogo que se importa desde db/catalog/catalogo.json (USDA FoodData Central SR Legacy,
-- dominio público, más recetas chilenas de referencia). No tiene datos de personas: todas las cuentas lo leen y
-- solo el dueño de las tablas (las migraciones e importaciones) lo escribe. El diario guarda su propia copia de
-- los valores, así que actualizar el catálogo no cambia el historial.
create table if not exists app.food (
  id text primary key check (id ~ '^[a-z0-9_]{1,64}$'),
  name text not null check (length(name) between 2 and 120),
  source_name text,
  synonyms text[] not null default '{}',
  category text not null,
  subcategory text not null,
  state text not null check (state in ('crudo', 'cocido', 'procesado', 'preparacion')),
  basis text not null default 'g' check (basis in ('g', 'ml')),
  density jsonb,
  -- Por 100 g: kcal, protein, carbs, fat, fiber, sugars, sodiumMg, satFat. null = desconocido (nunca cero).
  per100 jsonb not null,
  kcal_source text not null check (kcal_source in ('declarada', 'atwater', 'receta')),
  kcal_atwater numeric(7,1),
  portions jsonb not null default '[]',
  ingredients jsonb,
  yield_g numeric(8,1),
  assumptions text,
  -- { contains: [...], mayContain: [...], info: completa | incompleta }
  allergens jsonb not null,
  -- { name, dataset, fdcId, ndb, published, category, license }
  source jsonb not null,
  verification text not null check (verification in ('fuente_oficial', 'receta_referencia', 'incompleto', 'demostracion')),
  planning_ok boolean not null,
  hidden boolean not null default false,
  active boolean not null default true,
  content_hash text not null,
  catalog_version text not null,
  updated_at date not null
);
create index if not exists food_category_idx on app.food (category, subcategory) where active;
create unique index if not exists food_fdc_idx on app.food (((source ->> 'fdcId')::bigint)) where source ->> 'fdcId' is not null;

-- Registro de cada importación (qué archivo, qué versión, cuántos cambios).
create table if not exists app.catalog_import (
  id bigserial primary key,
  catalog_version text not null,
  sources jsonb not null,
  inserted integer not null,
  updated integer not null,
  deactivated integer not null,
  unchanged integer not null,
  imported_at timestamptz not null default now()
);

grant select on app.food to eat4fun_app;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    grant select on app.food to eat4fun_web;
  end if;
end $$;
