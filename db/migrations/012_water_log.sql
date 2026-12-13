-- Fase B: registro de agua e hidratación. Sin meta universal: la app no inventa cuánto debe tomar cada persona.
create table if not exists app.water_log (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user" ("id") on delete cascade,
  consumed_on date not null,
  consumed_time time,
  ml integer not null check (ml between 1 and 5000),
  label text check (label is null or length(label) <= 30),
  idempotency_key text check (idempotency_key is null or length(idempotency_key) between 8 and 120),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists water_log_idem_idx on app.water_log (user_id, idempotency_key) where idempotency_key is not null;
create index if not exists water_log_user_day_idx on app.water_log (user_id, consumed_on);
alter table app.water_log enable row level security;
alter table app.water_log force row level security;
drop policy if exists own_rows on app.water_log;
create policy own_rows on app.water_log to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
grant select, insert, update, delete on app.water_log to eat4fun_app;
