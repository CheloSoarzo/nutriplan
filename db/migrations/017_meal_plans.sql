-- Fase C2 (0.9.0-c2): minutas persistentes con versiones, lista de compras y peso real de unidades.
-- - app.meal_plan: una minuta (día, semana, 15 días o mes) de una persona. current_version apunta a la versión vigente.
-- - app.meal_plan_version: cada versión guarda la FOTO completa (comidas, ingredientes, cantidades, nutrientes,
--   objetivos y preferencias usadas, versión del catálogo y de las recetas). Un cambio posterior del catálogo no
--   altera una minuta guardada. op_key hace idempotente cada cambio (un doble toque no crea dos versiones).
-- - app.shopping_item: lista de compras de una minuta. Lo que viene de la minuta (needed) se recalcula al cambiarla;
--   lo que la persona editó (qty, checked, at_home) o agregó a mano (manual) no se borra en silencio.
-- - app.food_unit: peso real de una unidad habitual (p. ej. «mi marraqueta pesa 90 g»), por persona.
-- Todo con RLS forzado y borrado en cascada con la cuenta.

create table if not exists app.meal_plan (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user" ("id") on delete cascade,
  period text not null check (period in ('dia', 'semana', 'quincena', 'mes')),
  start_date date not null,
  end_date date not null check (end_date >= start_date and end_date - start_date <= 34),
  current_version integer not null default 1 check (current_version >= 1),
  status text not null default 'activa' check (status in ('activa', 'archivada')),
  idempotency_key text check (idempotency_key is null or length(idempotency_key) between 8 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists meal_plan_idem_idx on app.meal_plan (user_id, idempotency_key) where idempotency_key is not null;
create index if not exists meal_plan_user_idx on app.meal_plan (user_id, start_date desc, created_at desc);

create table if not exists app.meal_plan_version (
  plan_id uuid not null references app.meal_plan (id) on delete cascade,
  user_id text not null references "user" ("id") on delete cascade,
  version integer not null check (version >= 1),
  reason text not null check (length(reason) between 1 and 120),
  op_key text check (op_key is null or length(op_key) between 8 and 80),
  inputs jsonb not null,
  days jsonb not null,
  totals jsonb not null,
  catalog_version text not null,
  recipes_version text not null,
  created_at timestamptz not null default now(),
  primary key (plan_id, version)
);
create unique index if not exists meal_plan_version_op_idx on app.meal_plan_version (plan_id, op_key) where op_key is not null;

create table if not exists app.shopping_item (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user" ("id") on delete cascade,
  plan_id uuid not null references app.meal_plan (id) on delete cascade,
  food_id text check (food_id is null or food_id ~ '^[a-z0-9_]{1,64}$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  category text not null check (length(category) between 1 and 40),
  -- Lo que pide la minuta (g o ml), recalculado en cada versión. null en ítems manuales.
  needed numeric(10, 1),
  units integer,
  unit_label text check (unit_label is null or length(unit_label) <= 40),
  basis text not null default 'g' check (basis in ('g', 'ml', 'unidad')),
  estimated boolean not null default false,
  -- Lo que la persona fijó (texto corto, p. ej. «2 kg» o «1 bandeja»). null = usar lo calculado.
  qty_text text check (qty_text is null or length(qty_text) <= 40),
  checked boolean not null default false,
  at_home boolean not null default false,
  manual boolean not null default false,
  -- La minuta ya no lo pide, pero la persona lo había marcado o editado: se conserva y se avisa.
  orphan boolean not null default false,
  plan_version integer not null default 1,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists shopping_food_idx on app.shopping_item (plan_id, food_id) where food_id is not null and not manual;
create index if not exists shopping_user_idx on app.shopping_item (user_id, plan_id);

create table if not exists app.food_unit (
  user_id text not null references "user" ("id") on delete cascade,
  food_id text not null check (food_id ~ '^[a-z0-9_]{1,64}$'),
  name text not null check (length(btrim(name)) between 1 and 40),
  grams numeric(7, 1) not null check (grams > 0 and grams <= 2000),
  updated_at timestamptz not null default now(),
  primary key (user_id, food_id)
);

alter table app.meal_plan enable row level security;
alter table app.meal_plan force row level security;
alter table app.meal_plan_version enable row level security;
alter table app.meal_plan_version force row level security;
alter table app.shopping_item enable row level security;
alter table app.shopping_item force row level security;
alter table app.food_unit enable row level security;
alter table app.food_unit force row level security;

drop policy if exists own_rows on app.meal_plan;
create policy own_rows on app.meal_plan to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.meal_plan_version;
create policy own_rows on app.meal_plan_version to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.shopping_item;
create policy own_rows on app.shopping_item to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.food_unit;
create policy own_rows on app.food_unit to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());

-- Las versiones no se editan ni se borran una a una (historial): solo se agregan. Se borran con la minuta o la cuenta.
grant select, insert, update, delete on app.meal_plan, app.shopping_item, app.food_unit to eat4fun_app;
grant select, insert on app.meal_plan_version to eat4fun_app;
