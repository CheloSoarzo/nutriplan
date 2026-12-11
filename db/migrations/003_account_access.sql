-- Habilitación de cuentas (pago presencial, sin pasarela). Solo el servidor la lee y la cambia la administración;
-- no tiene RLS de usuario porque eat4fun_app no tiene permisos sobre ella.
create table if not exists app.account_access (
  user_id text primary key references "user" ("id") on delete cascade,
  status text not null default 'trial' check (status in ('trial', 'active', 'suspended')),
  trial_ends_at timestamptz,
  paid_until timestamptz,
  note text check (note is null or length(note) <= 200),
  updated_at timestamptz not null default now(),
  updated_by text
);
revoke all on app.account_access from eat4fun_app;
