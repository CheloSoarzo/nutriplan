-- Datos de la app por persona, aislados con Row Level Security (D4).
-- El servidor trabaja como el rol eat4fun_app (sin BYPASSRLS) y en cada transacción fija app.user_id con el
-- usuario de la sesión de Better Auth. FORCE hace que la regla aplique incluso al dueño de la tabla.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'eat4fun_app') then
    create role eat4fun_app nologin nobypassrls;
  end if;
end $$;
grant eat4fun_app to current_user;

create schema if not exists app;
grant usage on schema app to eat4fun_app;

create or replace function app.current_user_id() returns text
  language sql stable as $$ select nullif(current_setting('app.user_id', true), '') $$;

-- Memoria del asistente (nunca datos clínicos: se filtran en el servidor).
create table if not exists app.memory_item (
  id text primary key,
  user_id text not null references "user" ("id") on delete cascade,
  kind text not null check (kind in ('preferencia', 'evita', 'objetivo', 'contexto')),
  text text not null check (length(text) <= 200),
  created_at timestamptz not null default now()
);
create index if not exists memory_item_user_idx on app.memory_item (user_id);

-- Conversación con el asistente (retención configurable, D21; se borra con la cuenta).
create table if not exists app.conversation_turn (
  id bigserial primary key,
  user_id text not null references "user" ("id") on delete cascade,
  position int not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  meta jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, position)
);

-- Consumo de IA: sin contenido. user_id para el panel por usuario; se borra con la cuenta.
create table if not exists app.ai_usage (
  id bigserial primary key,
  user_id text references "user" ("id") on delete cascade,
  user_hash text not null,
  at timestamptz not null default now(),
  line jsonb not null
);
create index if not exists ai_usage_at_idx on app.ai_usage (at);

alter table app.memory_item enable row level security;
alter table app.memory_item force row level security;
alter table app.conversation_turn enable row level security;
alter table app.conversation_turn force row level security;
alter table app.ai_usage enable row level security;
alter table app.ai_usage force row level security;

drop policy if exists own_rows on app.memory_item;
create policy own_rows on app.memory_item to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
drop policy if exists own_rows on app.conversation_turn;
create policy own_rows on app.conversation_turn to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
-- Consumo: cada persona solo inserta y ve lo suyo. El total (presupuesto, panel) se lee con la función de abajo.
drop policy if exists own_rows on app.ai_usage;
create policy own_rows on app.ai_usage to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());

grant select, insert, update, delete on app.memory_item, app.conversation_turn to eat4fun_app;
grant select, insert on app.ai_usage to eat4fun_app;
grant usage on all sequences in schema app to eat4fun_app;

-- Lectura agregada para el presupuesto y el panel de administración: solo métricas, sin contenido ni id real.
create or replace function app.usage_lines(since timestamptz) returns table (line jsonb)
  language sql stable security definer set search_path = app, pg_temp as $$
  select line from app.ai_usage where at >= since order by at
$$;
revoke all on function app.usage_lines(timestamptz) from public;
