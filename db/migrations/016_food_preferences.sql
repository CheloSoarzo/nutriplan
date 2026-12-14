-- Fase C1 (0.9.0): preferencias alimentarias, favoritos e historial de búsqueda.
-- - app.food_preference: qué no le gusta, qué no consume por decisión, alergias, intolerancias, qué le encanta y qué
--   quiere mantener, con identificadores normalizados (alimento del catálogo, alérgeno, categoría o patrón). Las
--   declaraciones «no tengo alergias conocidas» y similares son filas con item_type 'ninguno'.
-- - app.favorite: alimentos favoritos y comidas habituales (combinaciones que se registran con pocos toques).
-- - app.food_search: últimas búsquedas de la persona (se guardan las 30 más recientes).
-- Todo con RLS forzado.

create table if not exists app.food_preference (
  user_id text not null references "user" ("id") on delete cascade,
  kind text not null check (kind in ('no_gusta', 'no_consumo', 'alergia', 'intolerancia', 'encanta', 'mantener', 'patron')),
  item_type text not null check (item_type in ('alimento', 'alergeno', 'categoria', 'patron', 'texto', 'ninguno')),
  item_id text not null check (length(item_id) between 1 and 80),
  label text check (label is null or length(label) <= 80),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, item_type, item_id)
);

create table if not exists app.preference_version (
  user_id text primary key references "user" ("id") on delete cascade,
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default now()
);

create table if not exists app.favorite (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user" ("id") on delete cascade,
  kind text not null check (kind in ('alimento', 'comida')),
  name text not null check (length(btrim(name)) between 1 and 80),
  food_ref text check (food_ref is null or food_ref ~ '^(catalog|custom):[A-Za-z0-9_-]{1,64}$'),
  slot text check (slot is null or slot in ('desayuno', 'almuerzo', 'once', 'cena', 'colacion')),
  -- Comida habitual: [{ ref, quantity, unit }]. Sin valores nutricionales: el servidor los calcula al registrar.
  items jsonb,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'alimento' and food_ref is not null and items is null) or (kind = 'comida' and items is not null))
);
create unique index if not exists favorite_food_idx on app.favorite (user_id, food_ref) where kind = 'alimento';
create unique index if not exists favorite_meal_name_idx on app.favorite (user_id, lower(name)) where kind = 'comida';

create table if not exists app.food_search (
  id bigserial primary key,
  user_id text not null references "user" ("id") on delete cascade,
  query text not null check (length(query) between 1 and 60),
  chosen_ref text check (chosen_ref is null or chosen_ref ~ '^(catalog|custom):[A-Za-z0-9_-]{1,64}$'),
  created_at timestamptz not null default now()
);
create index if not exists food_search_user_idx on app.food_search (user_id, created_at desc);

alter table app.food_preference enable row level security;
alter table app.food_preference force row level security;
alter table app.preference_version enable row level security;
alter table app.preference_version force row level security;
alter table app.favorite enable row level security;
alter table app.favorite force row level security;
alter table app.food_search enable row level security;
alter table app.food_search force row level security;

drop policy if exists own_rows on app.food_preference;
create policy own_rows on app.food_preference to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.preference_version;
create policy own_rows on app.preference_version to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.favorite;
create policy own_rows on app.favorite to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.food_search;
create policy own_rows on app.food_search to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());

grant select, insert, update, delete on app.food_preference, app.preference_version, app.favorite, app.food_search to eat4fun_app;
grant usage on sequence app.food_search_id_seq to eat4fun_app;
