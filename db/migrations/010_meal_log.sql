-- Fase B (0.8.0): diario de comidas real en PostgreSQL.
-- - app.custom_food: alimentos que la persona crea (etiqueta, valores propios o estimados), listos para convivir
--   con el catálogo de la fase C.
-- - app.meal_log: cada comida registrada (fecha de consumo local, momento, origen) con el total calculado en el
--   servidor y una versión para el control de concurrencia (no se pisa en silencio un cambio de otro dispositivo).
-- - app.meal_log_item: cada ingrediente con la FOTO de sus valores por 100 g al momento de registrar: si el catálogo
--   cambia después, el historial no cambia.
-- Todo con RLS forzado: cada persona ve y toca solo lo suyo, también si el código tuviera un error.

create table if not exists app.custom_food (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user" ("id") on delete cascade,
  name text not null check (length(btrim(name)) between 2 and 80),
  -- Valores por 100 g (o 100 ml). La energía se calcula con 4/4/9 desde los macros (ADR-007);
  -- label_kcal guarda la de la etiqueta solo para revisar coherencia.
  protein numeric(6,2) not null check (protein between 0 and 100),
  carbs numeric(6,2) not null check (carbs between 0 and 100),
  fat numeric(6,2) not null check (fat between 0 and 100),
  fiber numeric(6,2) check (fiber between 0 and 100),
  label_kcal numeric(7,1) check (label_kcal between 0 and 950),
  basis text not null default 'g' check (basis in ('g', 'ml')),
  -- Porción o unidad habitual («1 taza = 240 ml»), opcional.
  unit_name text check (unit_name is null or length(unit_name) between 1 and 30),
  unit_grams numeric(7,1) check (unit_grams is null or unit_grams between 1 and 3000),
  source text not null check (source in ('etiqueta', 'persona', 'estimado')),
  estimated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (protein + carbs + fat <= 100.5)
);
create unique index if not exists custom_food_user_name_idx on app.custom_food (user_id, lower(name));

create table if not exists app.meal_log (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user" ("id") on delete cascade,
  consumed_on date not null,
  consumed_time time,
  time_zone text not null default 'America/Santiago' check (length(time_zone) between 3 and 64),
  slot text not null check (slot in ('desayuno', 'almuerzo', 'once', 'cena', 'colacion')),
  origin text not null check (origin in ('manual', 'texto', 'plan', 'asistente', 'foto')),
  planned_meal_id text check (planned_meal_id is null or length(planned_meal_id) <= 80),
  title text check (title is null or length(title) <= 120),
  -- Totales calculados por el servidor (suma de los ítems), guardados para que el balance sea estable.
  kcal numeric(8,1) not null check (kcal >= 0 and kcal <= 20000),
  protein numeric(7,1) not null check (protein >= 0),
  carbs numeric(7,1) not null check (carbs >= 0),
  fat numeric(7,1) not null check (fat >= 0),
  fiber numeric(7,1) check (fiber >= 0),
  fiber_complete boolean not null default false,
  idempotency_key text check (idempotency_key is null or length(idempotency_key) between 8 and 120),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists meal_log_idem_idx on app.meal_log (user_id, idempotency_key) where idempotency_key is not null;
create index if not exists meal_log_user_day_idx on app.meal_log (user_id, consumed_on);

create table if not exists app.meal_log_item (
  id bigserial primary key,
  meal_id uuid not null references app.meal_log (id) on delete cascade,
  user_id text not null references "user" ("id") on delete cascade,
  position smallint not null check (position between 0 and 49),
  food_ref text not null check (food_ref ~ '^(catalog|custom):[A-Za-z0-9_-]{1,64}$'),
  name text not null check (length(name) between 1 and 80),
  grams numeric(7,1) not null check (grams > 0 and grams <= 5000),
  quantity numeric(7,2) check (quantity is null or quantity > 0),
  unit text not null default 'g' check (unit in ('g', 'ml', 'unidad', 'porcion')),
  -- Foto de los valores por 100 g usados en el cálculo (no cambia si el catálogo cambia).
  per100 jsonb not null,
  kcal numeric(8,1) not null check (kcal >= 0),
  protein numeric(7,1) not null check (protein >= 0),
  carbs numeric(7,1) not null check (carbs >= 0),
  fat numeric(7,1) not null check (fat >= 0),
  fiber numeric(7,1) check (fiber >= 0),
  source text not null check (length(source) between 1 and 80),
  estimated boolean not null default false,
  unique (meal_id, position)
);
create index if not exists meal_log_item_meal_idx on app.meal_log_item (meal_id);
create index if not exists meal_log_item_user_idx on app.meal_log_item (user_id);

alter table app.custom_food enable row level security;
alter table app.custom_food force row level security;
alter table app.meal_log enable row level security;
alter table app.meal_log force row level security;
alter table app.meal_log_item enable row level security;
alter table app.meal_log_item force row level security;

drop policy if exists own_rows on app.custom_food;
create policy own_rows on app.custom_food to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.meal_log;
create policy own_rows on app.meal_log to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
-- Un ítem solo puede colgar de una comida propia (además de tener el user_id propio).
drop policy if exists own_rows on app.meal_log_item;
create policy own_rows on app.meal_log_item to eat4fun_app
  using (user_id = app.current_user_id())
  with check (user_id = app.current_user_id()
    and exists (select 1 from app.meal_log m where m.id = meal_id and m.user_id = app.current_user_id()));

grant select, insert, update, delete on app.custom_food, app.meal_log, app.meal_log_item to eat4fun_app;
grant usage on sequence app.meal_log_item_id_seq to eat4fun_app;
