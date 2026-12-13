-- Fase B: objetivos diarios históricos. Cuando un día ya se usó (se vio o se registró algo), su tabla de
-- objetivos por tipo de día queda guardada: si después cambia el perfil, los días pasados NO cambian en silencio.
-- El día de hoy se actualiza al guardar el perfil; los futuros se calculan en vivo.
-- base: objetivos por tipo de día (descanso, fuerza…) vigentes ese día; el tipo de día sale de los
-- entrenamientos de esa fecha, así un entrenamiento agregado después usa la base de ese día (sin doble conteo:
-- la energía del deporte ya va en el factor del tipo de día, no se suma aparte).
create table if not exists app.daily_target (
  user_id text not null references "user" ("id") on delete cascade,
  day date not null,
  base jsonb not null,
  profile_updated_at text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table app.daily_target enable row level security;
alter table app.daily_target force row level security;
drop policy if exists own_rows on app.daily_target;
create policy own_rows on app.daily_target to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
grant select, insert, update, delete on app.daily_target to eat4fun_app;
