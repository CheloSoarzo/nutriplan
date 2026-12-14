-- 1.0.0-rc.1 (A6, beta privada): acceso solo por invitación (máximo inicial 20 adultos), extensión manual de la
-- prueba y evaluación al final. Qué se guarda: el correo invitado (para permitir su registro), quién invitó y cuándo,
-- y la cuenta que lo activó. Las evaluaciones guardan una nota de 1 a 5 y texto libre que escribe la persona
-- (el formulario pide no incluir datos de salud). Nada clínico.

create table if not exists app.beta_invite (
  email text primary key check (email = lower(btrim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(email) <= 254),
  invited_at timestamptz not null default now(),
  invited_by text not null check (length(invited_by) between 3 and 260),
  revoked_at timestamptz,
  user_id text unique references "user"(id) on delete cascade,
  activated_at timestamptz
);
create index if not exists beta_invite_active_idx on app.beta_invite (invited_at desc) where revoked_at is null;

create table if not exists app.beta_feedback (
  id bigserial primary key,
  user_id text not null references "user"(id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('evaluacion', 'error', 'sugerencia')),
  rating smallint check (rating between 1 and 5),
  body text check (body is null or length(body) <= 2000),
  check (kind <> 'evaluacion' or rating is not null),
  check (kind = 'evaluacion' or (body is not null and length(btrim(body)) > 0))
);
create index if not exists beta_feedback_at_idx on app.beta_feedback (at desc);
create index if not exists beta_feedback_user_idx on app.beta_feedback (user_id, at desc);

-- Nuevas acciones del registro de auditoría.
alter table app.admin_audit drop constraint if exists admin_audit_action_check;
alter table app.admin_audit add constraint admin_audit_action_check check (action in (
  'habilitar_dias', 'habilitar_sin_vencimiento', 'pausar', 'editar_nota', 'config_comercial',
  'invitar_beta', 'revocar_invitacion', 'extender_prueba'
));

-- Ningún rol personal las ve. El servidor (eat4fun_web) administra invitaciones y lee/agrega evaluaciones.
revoke all on app.beta_invite, app.beta_feedback from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_app') then
    execute 'revoke all on app.beta_invite, app.beta_feedback from eat4fun_app';
  end if;
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    execute 'grant select, insert, update on app.beta_invite to eat4fun_web';
    execute 'grant select, insert on app.beta_feedback to eat4fun_web';
    execute 'grant usage on sequence app.beta_feedback_id_seq to eat4fun_web';
  end if;
end $$;
