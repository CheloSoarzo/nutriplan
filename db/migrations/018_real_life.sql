-- Fase C3: despensa, sobras, precios propios, presupuesto, meal prep y compras conectadas a la despensa.
-- Todo por persona, con RLS forzada y cascada al borrar la cuenta. Nada de esto modifica el diario alimentario.
-- Solo crea tablas y agrega columnas opcionales; no cambia filas existentes.

-- Despensa: lo que la persona tiene en casa. Disponible ≠ comprado ≠ consumido (estado explícito).
create table if not exists app.pantry_item (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user" ("id") on delete cascade,
  food_id text check (food_id is null or food_id ~ '^[a-z0-9_]{1,64}$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  quantity numeric(10, 1) check (quantity is null or (quantity > 0 and quantity <= 100000)),
  unit text not null default 'g' check (unit in ('g', 'ml', 'unidad')),
  added_on date not null default current_date,
  expires_on date,
  status text not null default 'disponible' check (status in ('disponible', 'usado', 'descartado')),
  location text check (location is null or location in ('refrigerador', 'congelador', 'despensa')),
  source text not null default 'manual' check (source in ('manual', 'catalogo', 'favorito', 'compras')),
  shopping_item_id uuid,
  idempotency_key text check (idempotency_key is null or length(idempotency_key) between 8 and 80),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pantry_user_idx on app.pantry_item (user_id, status);
create unique index if not exists pantry_key_idx on app.pantry_item (user_id, idempotency_key) where idempotency_key is not null;
-- Un ítem de compras se pasa a la despensa una sola vez.
create unique index if not exists pantry_shop_idx on app.pantry_item (user_id, shopping_item_id) where shopping_item_id is not null;

-- Sobras: preparaciones cocinadas. Sin fecha de preparación no se proponen; nunca se inventa una fecha de vencimiento.
create table if not exists app.leftover (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user" ("id") on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  recipe_id text check (recipe_id is null or recipe_id ~ '^[a-z0-9_]{1,64}$'),
  portions numeric(4, 1) check (portions is null or (portions > 0 and portions <= 50)),
  grams numeric(7, 1) check (grams is null or (grams > 0 and grams <= 20000)),
  prepared_on date,
  storage text not null check (storage in ('refrigerador', 'congelador', 'ambiente')),
  stored_on date,
  thawed_on date,
  status text not null default 'disponible' check (status in ('disponible', 'usada', 'descartada')),
  exclude_from_plan boolean not null default false,
  idempotency_key text check (idempotency_key is null or length(idempotency_key) between 8 and 80),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leftover_user_idx on app.leftover (user_id, status);
create unique index if not exists leftover_key_idx on app.leftover (user_id, idempotency_key) where idempotency_key is not null;

-- Precios: solo los que informa la persona (o una fuente verificable autorizada). Nunca inventados ni extraídos.
create table if not exists app.food_price (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user" ("id") on delete cascade,
  food_id text check (food_id is null or food_id ~ '^[a-z0-9_]{1,64}$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  price_clp integer not null check (price_clp > 0 and price_clp <= 10000000),
  unit_label text check (unit_label is null or length(unit_label) <= 40),
  -- Peso o volumen comercial del envase o unidad que compró (g o ml). Sin él no se calcula precio por 100 g.
  grams numeric(9, 1) check (grams is null or (grams > 0 and grams <= 100000)),
  observed_on date not null default current_date,
  store text check (store is null or length(store) <= 60),
  region text check (region is null or length(region) <= 60),
  source text not null default 'usuario' check (source in ('usuario', 'fuente')),
  source_ref text check (source_ref is null or length(source_ref) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists food_price_user_idx on app.food_price (user_id, food_id, observed_on desc);

-- Presupuesto alimentario (uno por persona).
create table if not exists app.food_budget (
  user_id text primary key references "user" ("id") on delete cascade,
  period text not null check (period in ('diario', 'semanal', 'mensual')),
  amount_clp integer not null check (amount_clp > 0 and amount_clp <= 100000000),
  version integer not null default 1 check (version >= 1),
  updated_at timestamptz not null default now()
);

-- Planificación de meal prep guardada (instantánea de la minuta usada).
create table if not exists app.meal_prep (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user" ("id") on delete cascade,
  plan_id uuid not null references app.meal_plan (id) on delete cascade,
  plan_version integer not null,
  inputs jsonb not null,
  result jsonb not null,
  idempotency_key text check (idempotency_key is null or length(idempotency_key) between 8 and 80),
  created_at timestamptz not null default now()
);
create index if not exists meal_prep_user_idx on app.meal_prep (user_id, created_at desc);
create unique index if not exists meal_prep_key_idx on app.meal_prep (user_id, idempotency_key) where idempotency_key is not null;

-- Compras: cuánto quiere comprar la persona, su precio y si ya pasó a la despensa.
alter table app.shopping_item add column if not exists buy_text text check (buy_text is null or length(buy_text) <= 40);
alter table app.shopping_item add column if not exists price_clp integer check (price_clp is null or (price_clp > 0 and price_clp <= 10000000));
alter table app.shopping_item add column if not exists transferred_at timestamptz;

alter table app.pantry_item enable row level security;
alter table app.pantry_item force row level security;
alter table app.leftover enable row level security;
alter table app.leftover force row level security;
alter table app.food_price enable row level security;
alter table app.food_price force row level security;
alter table app.food_budget enable row level security;
alter table app.food_budget force row level security;
alter table app.meal_prep enable row level security;
alter table app.meal_prep force row level security;

drop policy if exists own_rows on app.pantry_item;
create policy own_rows on app.pantry_item to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.leftover;
create policy own_rows on app.leftover to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.food_price;
create policy own_rows on app.food_price to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.food_budget;
create policy own_rows on app.food_budget to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.meal_prep;
create policy own_rows on app.meal_prep to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());

grant select, insert, update, delete on app.pantry_item, app.leftover, app.food_price, app.food_budget to eat4fun_app;
grant select, insert, delete on app.meal_prep to eat4fun_app;
