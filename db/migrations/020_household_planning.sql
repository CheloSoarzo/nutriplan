-- Fase C4.2 (0.9.0-c4): planificación compartida. Minuta del grupo con versiones inmutables, porciones por persona
-- (cada persona ve las suyas; las de otra solo si esa persona lo autorizó), respuesta de cada integrante
-- (aceptar/rechazar: nada entra a una minuta personal sin aceptación), compras del grupo, despensa y precios
-- compartidos (extensión de las tablas de C3 con household_id), movimientos de despensa y presupuesto del grupo.
-- Las políticas own_rows de despensa y precios se ACOTAN a filas personales (household_id null): una fila del grupo
-- no queda accesible por haberla creado si la persona sale del grupo. No se cambian filas existentes (todas quedan
-- con household_id null = personales).

-- ---------- Funciones de permiso ----------
create or replace function app.can_edit_household(hid uuid, what text) returns boolean
  language sql stable security definer set search_path = app, pg_temp as $$
  select exists (select 1 from app.household_member m join app.household h on h.id = m.household_id
                 where m.household_id = hid and m.user_id = app.current_user_id() and m.status = 'activo'
                   and h.subscription_status not in ('vencida', 'cancelada')
                   and (select count(*) from app.household_member x where x.household_id = hid and x.status = 'activo') <= h.capacity
                   and case what when 'shopping' then m.can_edit_shopping when 'pantry' then m.can_edit_pantry when 'plan' then true else false end)
$$;
-- ¿La persona «owner» de una porción autorizó que el grupo la vea?
create or replace function app.member_shares_portions(hid uuid, member text) returns boolean
  language sql stable security definer set search_path = app, pg_temp as $$
  select exists (select 1 from app.household_member m where m.household_id = hid and m.user_id = member
                 and m.status = 'activo' and m.share_portions)
$$;
revoke all on function app.can_edit_household(uuid, text) from public;
revoke all on function app.member_shares_portions(uuid, text) from public;
grant execute on function app.can_edit_household(uuid, text), app.member_shares_portions(uuid, text) to eat4fun_app;

-- ---------- Minuta del grupo ----------
create table if not exists app.household_plan (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references app.household (id) on delete cascade,
  period text not null check (period in ('dia', 'semana', 'quincena', 'mes')),
  start_date date not null,
  end_date date not null check (end_date >= start_date and end_date - start_date <= 34),
  current_version integer not null default 1 check (current_version >= 1),
  status text not null default 'activa' check (status in ('activa', 'archivada')),
  idempotency_key text check (idempotency_key is null or length(idempotency_key) between 8 and 80),
  created_by text references "user" ("id") on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists household_plan_idem_idx on app.household_plan (household_id, idempotency_key) where idempotency_key is not null;
create index if not exists household_plan_hh_idx on app.household_plan (household_id, start_date desc);

-- Versión: comidas compartidas con la preparación y las cantidades TOTALES para cocinar (suma de porciones).
-- No guarda porciones por persona ni datos de perfil (eso va en household_plan_portion).
create table if not exists app.household_plan_version (
  plan_id uuid not null references app.household_plan (id) on delete cascade,
  household_id uuid not null references app.household (id) on delete cascade,
  version integer not null check (version >= 1),
  reason text not null check (length(reason) between 1 and 120),
  op_key text check (op_key is null or length(op_key) between 8 and 80),
  inputs jsonb not null,
  days jsonb not null,
  status text not null default 'vigente' check (status in ('vigente', 'invalidada')),
  invalid_reason text check (invalid_reason is null or length(invalid_reason) <= 120),
  catalog_version text not null,
  recipes_version text not null,
  created_by text references "user" ("id") on delete set null,
  created_at timestamptz not null default now(),
  primary key (plan_id, version)
);
create unique index if not exists household_plan_version_op_idx on app.household_plan_version (plan_id, op_key) where op_key is not null;

-- Porción de cada persona (sus cantidades, medidas y nutrientes). La ve su dueña; el resto del grupo, solo si ella
-- lo autorizó (share_portions). Se borra si revoca el consentimiento o sale del grupo.
create table if not exists app.household_plan_portion (
  plan_id uuid not null,
  version integer not null,
  household_id uuid not null references app.household (id) on delete cascade,
  user_id text not null references "user" ("id") on delete cascade,
  portions jsonb not null,
  created_at timestamptz not null default now(),
  primary key (plan_id, version, user_id),
  foreign key (plan_id, version) references app.household_plan_version (plan_id, version) on delete cascade
);
create index if not exists household_plan_portion_user_idx on app.household_plan_portion (user_id);

-- Respuesta de cada integrante a una versión. Aceptar copia sus porciones a su minuta personal (nueva versión).
create table if not exists app.household_plan_response (
  plan_id uuid not null,
  version integer not null,
  household_id uuid not null references app.household (id) on delete cascade,
  user_id text not null references "user" ("id") on delete cascade,
  decision text not null check (decision in ('aceptada', 'rechazada')),
  personal_plan_id uuid,
  personal_version integer,
  at timestamptz not null default now(),
  primary key (plan_id, version, user_id),
  foreign key (plan_id, version) references app.household_plan_version (plan_id, version) on delete cascade
);

-- Compras del grupo: una sola lista consolidada por minuta del grupo. updated_by registra quién cambió cada ítem.
create table if not exists app.household_shopping_item (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references app.household (id) on delete cascade,
  plan_id uuid not null references app.household_plan (id) on delete cascade,
  food_id text check (food_id is null or food_id ~ '^[a-z0-9_]{1,64}$'),
  name text not null check (length(btrim(name)) between 1 and 80),
  category text not null check (length(category) between 1 and 40),
  needed numeric(10, 1),
  units integer,
  unit_label text check (unit_label is null or length(unit_label) <= 40),
  basis text not null default 'g' check (basis in ('g', 'ml', 'unidad')),
  estimated boolean not null default false,
  qty_text text check (qty_text is null or length(qty_text) <= 40),
  buy_text text check (buy_text is null or length(buy_text) <= 40),
  price_clp integer check (price_clp is null or (price_clp > 0 and price_clp <= 10000000)),
  checked boolean not null default false,
  manual boolean not null default false,
  orphan boolean not null default false,
  transferred_at timestamptz,
  plan_version integer not null default 1,
  version integer not null default 1 check (version >= 1),
  updated_by text references "user" ("id") on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists household_shop_food_idx on app.household_shopping_item (plan_id, food_id) where food_id is not null and not manual;
create index if not exists household_shop_hh_idx on app.household_shopping_item (household_id, plan_id);

-- Lo que cada persona come en sus comidas INDIVIDUALES, solo si lo autorizó (include_individual), agregado por
-- alimento (sin comidas, días ni horarios). El grupo solo ve la suma de todas las personas (función de abajo).
create table if not exists app.household_individual_need (
  user_id text not null references "user" ("id") on delete cascade,
  household_id uuid not null references app.household (id) on delete cascade,
  plan_id uuid not null references app.household_plan (id) on delete cascade,
  needs jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, plan_id)
);

create table if not exists app.household_budget (
  household_id uuid primary key references app.household (id) on delete cascade,
  period text not null check (period in ('semanal', 'mensual')),
  amount_clp integer not null check (amount_clp > 0 and amount_clp <= 100000000),
  version integer not null default 1 check (version >= 1),
  updated_by text references "user" ("id") on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------- Despensa y precios compartidos (extensión de C3) ----------
alter table app.pantry_item add column if not exists household_id uuid references app.household (id) on delete cascade;
alter table app.pantry_item add column if not exists updated_by text;
create index if not exists pantry_household_idx on app.pantry_item (household_id, status) where household_id is not null;
alter table app.food_price add column if not exists household_id uuid references app.household (id) on delete cascade;
create index if not exists food_price_household_idx on app.food_price (household_id, food_id) where household_id is not null;

create table if not exists app.pantry_movement (
  id bigserial primary key,
  pantry_item_id uuid not null references app.pantry_item (id) on delete cascade,
  household_id uuid references app.household (id) on delete cascade,
  user_id text references "user" ("id") on delete set null,
  delta numeric(10, 1) not null check (delta <> 0 and abs(delta) <= 100000),
  reason text not null check (reason in ('consumo', 'preparacion', 'compra', 'ajuste', 'descarte')),
  idempotency_key text check (idempotency_key is null or length(idempotency_key) between 8 and 80),
  at timestamptz not null default now()
);
create unique index if not exists pantry_movement_key_idx on app.pantry_movement (pantry_item_id, idempotency_key) where idempotency_key is not null;
create index if not exists pantry_movement_item_idx on app.pantry_movement (pantry_item_id, at desc);

-- ---------- RLS ----------
alter table app.household_plan enable row level security;
alter table app.household_plan force row level security;
alter table app.household_plan_version enable row level security;
alter table app.household_plan_version force row level security;
alter table app.household_plan_portion enable row level security;
alter table app.household_plan_portion force row level security;
alter table app.household_plan_response enable row level security;
alter table app.household_plan_response force row level security;
alter table app.household_shopping_item enable row level security;
alter table app.household_shopping_item force row level security;
alter table app.household_individual_need enable row level security;
alter table app.household_individual_need force row level security;
alter table app.household_budget enable row level security;
alter table app.household_budget force row level security;
alter table app.pantry_movement enable row level security;
alter table app.pantry_movement force row level security;

do $$ begin
  execute 'drop policy if exists owner_read on app.household_individual_need';
  execute format('create policy owner_read on app.household_individual_need to %I using (true) with check (true)', current_user);
end $$;

drop policy if exists members_rw on app.household_plan;
create policy members_rw on app.household_plan to eat4fun_app
  using (app.is_household_member(household_id)) with check (app.can_edit_household(household_id, 'plan'));
drop policy if exists members_rw on app.household_plan_version;
create policy members_read on app.household_plan_version for select to eat4fun_app using (app.is_household_member(household_id));
drop policy if exists members_insert on app.household_plan_version;
create policy members_insert on app.household_plan_version for insert to eat4fun_app
  with check (app.can_edit_household(household_id, 'plan') and created_by = app.current_user_id());
-- Invalidar una versión: solo cambia status/invalid_reason (permiso por columna).
drop policy if exists members_invalidate on app.household_plan_version;
create policy members_invalidate on app.household_plan_version for update to eat4fun_app
  using (app.is_household_member(household_id)) with check (app.is_household_member(household_id));

-- Porciones: la propia, o la de alguien que autorizó compartirla. El servidor, al generar, inserta las porciones de
-- todas las personas del grupo (como integrante que edita la minuta) y luego solo puede leer las autorizadas.
drop policy if exists portion_read on app.household_plan_portion;
create policy portion_read on app.household_plan_portion for select to eat4fun_app
  using (user_id = app.current_user_id()
         or (app.is_household_member(household_id) and app.member_shares_portions(household_id, user_id)));
drop policy if exists portion_insert on app.household_plan_portion;
create policy portion_insert on app.household_plan_portion for insert to eat4fun_app
  with check (app.can_edit_household(household_id, 'plan')
              and exists (select 1 from app.household_member m where m.household_id = household_plan_portion.household_id
                          and m.user_id = household_plan_portion.user_id and m.status = 'activo'));
drop policy if exists portion_delete_own on app.household_plan_portion;
create policy portion_delete_own on app.household_plan_portion for delete to eat4fun_app using (user_id = app.current_user_id());

drop policy if exists response_read on app.household_plan_response;
create policy response_read on app.household_plan_response for select to eat4fun_app using (app.is_household_member(household_id));
drop policy if exists response_own on app.household_plan_response;
create policy response_own on app.household_plan_response for insert to eat4fun_app
  with check (user_id = app.current_user_id() and app.is_household_member(household_id));

drop policy if exists members_read on app.household_shopping_item;
create policy members_read on app.household_shopping_item for select to eat4fun_app using (app.is_household_member(household_id));
drop policy if exists editors_write on app.household_shopping_item;
create policy editors_insert on app.household_shopping_item for insert to eat4fun_app
  with check (app.can_edit_household(household_id, 'shopping'));
drop policy if exists editors_update on app.household_shopping_item;
create policy editors_update on app.household_shopping_item for update to eat4fun_app
  using (app.can_edit_household(household_id, 'shopping')) with check (app.can_edit_household(household_id, 'shopping'));
drop policy if exists editors_delete on app.household_shopping_item;
create policy editors_delete on app.household_shopping_item for delete to eat4fun_app using (app.can_edit_household(household_id, 'shopping'));

drop policy if exists own_rows on app.household_individual_need;
create policy own_rows on app.household_individual_need to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id() and app.is_household_member(household_id));

drop policy if exists members_read on app.household_budget;
create policy members_read on app.household_budget for select to eat4fun_app using (app.is_household_member(household_id));
drop policy if exists editors_write on app.household_budget;
create policy editors_write on app.household_budget for insert to eat4fun_app with check (app.can_edit_household(household_id, 'shopping'));
drop policy if exists editors_update on app.household_budget;
create policy editors_update on app.household_budget for update to eat4fun_app
  using (app.can_edit_household(household_id, 'shopping')) with check (app.can_edit_household(household_id, 'shopping'));
drop policy if exists editors_delete on app.household_budget;
create policy editors_delete on app.household_budget for delete to eat4fun_app using (app.can_edit_household(household_id, 'shopping'));

-- Despensa: own_rows queda solo para filas personales; las del grupo, por membresía y permiso.
drop policy if exists own_rows on app.pantry_item;
create policy own_rows on app.pantry_item to eat4fun_app
  using (user_id = app.current_user_id() and household_id is null)
  with check (user_id = app.current_user_id() and household_id is null);
drop policy if exists household_read on app.pantry_item;
create policy household_read on app.pantry_item for select to eat4fun_app
  using (household_id is not null and app.is_household_member(household_id));
drop policy if exists household_insert on app.pantry_item;
create policy household_insert on app.pantry_item for insert to eat4fun_app
  with check (household_id is not null and user_id = app.current_user_id() and app.can_edit_household(household_id, 'pantry'));
drop policy if exists household_update on app.pantry_item;
create policy household_update on app.pantry_item for update to eat4fun_app
  using (household_id is not null and app.can_edit_household(household_id, 'pantry'))
  with check (household_id is not null and app.can_edit_household(household_id, 'pantry'));
drop policy if exists household_delete on app.pantry_item;
create policy household_delete on app.pantry_item for delete to eat4fun_app
  using (household_id is not null and app.can_edit_household(household_id, 'pantry'));

drop policy if exists own_rows on app.food_price;
create policy own_rows on app.food_price to eat4fun_app
  using (user_id = app.current_user_id() and household_id is null)
  with check (user_id = app.current_user_id() and household_id is null);
drop policy if exists household_read on app.food_price;
create policy household_read on app.food_price for select to eat4fun_app
  using (household_id is not null and app.is_household_member(household_id));
drop policy if exists household_insert on app.food_price;
create policy household_insert on app.food_price for insert to eat4fun_app
  with check (household_id is not null and user_id = app.current_user_id() and app.can_edit_household(household_id, 'shopping'));
drop policy if exists household_delete on app.food_price;
create policy household_delete on app.food_price for delete to eat4fun_app
  using (household_id is not null and app.can_edit_household(household_id, 'shopping'));

drop policy if exists movement_read on app.pantry_movement;
create policy movement_read on app.pantry_movement for select to eat4fun_app
  using ((household_id is null and user_id = app.current_user_id()) or (household_id is not null and app.is_household_member(household_id)));
drop policy if exists movement_insert on app.pantry_movement;
create policy movement_insert on app.pantry_movement for insert to eat4fun_app
  with check (user_id = app.current_user_id()
              and ((household_id is null) or app.can_edit_household(household_id, 'pantry')));

grant select, insert, update on app.household_plan to eat4fun_app;
grant select, insert on app.household_plan_version to eat4fun_app;
grant update (status, invalid_reason) on app.household_plan_version to eat4fun_app;
grant select, insert, delete on app.household_plan_portion to eat4fun_app;
grant select, insert on app.household_plan_response to eat4fun_app;
grant select, insert, update, delete on app.household_shopping_item, app.household_individual_need, app.household_budget to eat4fun_app;
grant select, insert on app.pantry_movement to eat4fun_app;
grant usage on all sequences in schema app to eat4fun_app;

-- Suma de lo que piden las comidas individuales de quienes lo autorizaron (sin decir de quién es cada cantidad).
create or replace function app.household_individual_needs(p_plan uuid)
  returns table (food_id text, grams numeric, people int)
  language sql stable security definer set search_path = app, pg_temp as $$
  select e->>'foodId', sum((e->>'grams')::numeric), count(distinct n.user_id)::int
    from app.household_individual_need n
    join app.household_member m on m.household_id = n.household_id and m.user_id = n.user_id
                               and m.status = 'activo' and m.include_individual
    cross join lateral jsonb_array_elements(n.needs) e
   where n.plan_id = p_plan and app.is_household_member(n.household_id)
   group by 1
$$;
revoke all on function app.household_individual_needs(uuid) from public;
grant execute on function app.household_individual_needs(uuid) to eat4fun_app;

-- Al salir o ser quitado, se borran sus porciones y sus necesidades individuales del grupo.
create or replace function app.household_member_left() returns trigger
  language plpgsql security definer set search_path = app, pg_temp as $$
begin
  if old.status = 'activo' and new.status <> 'activo' then
    delete from app.household_plan_portion where household_id = old.household_id and user_id = old.user_id;
    delete from app.household_individual_need where household_id = old.household_id and user_id = old.user_id;
    delete from app.household_planning_profile where user_id = old.user_id;
  end if;
  return new;
end $$;
revoke all on function app.household_member_left() from public;
drop trigger if exists household_member_left on app.household_member;
create trigger household_member_left after update of status on app.household_member
  for each row execute function app.household_member_left();

do $$ begin
  execute 'drop policy if exists owner_all on app.household_plan_portion';
  execute format('create policy owner_all on app.household_plan_portion for delete to %I using (true)', current_user);
end $$;
