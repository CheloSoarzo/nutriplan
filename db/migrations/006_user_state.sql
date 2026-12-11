-- Datos de la app por persona (perfil corporal, entrenamientos, medidas, evaluaciones, cambios de comidas,
-- cómo quiere que le hablen). Un documento JSON por persona, aislado con RLS como el resto (D4).
create table if not exists app.user_state (
  user_id text primary key references "user" ("id") on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table app.user_state enable row level security;
alter table app.user_state force row level security;
drop policy if exists own_rows on app.user_state;
create policy own_rows on app.user_state to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
grant select, insert, update, delete on app.user_state to eat4fun_app;
