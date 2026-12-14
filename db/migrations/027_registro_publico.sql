-- 1.0.0-rc.2 (apertura pública): una prueba gratis por persona y protección contra registros masivos.
-- app.trial_ledger: huella (HMAC con el secreto del servidor) del correo normalizado de quien ya tuvo una prueba.
--   Sobrevive a la eliminación de la cuenta para impedir pruebas repetidas; no guarda el correo ni nada más.
--   Se conserva 24 meses (db/ops/retencion.sql).
-- app.signup_attempt: intentos de registro y de enlace de acceso, con huella de la IP (no la IP) y el resultado.
--   Se conserva 30 días.
create table if not exists app.trial_ledger (
  email_hash text primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  first_at timestamptz not null default now()
);
create index if not exists trial_ledger_first_idx on app.trial_ledger (first_at);

create table if not exists app.signup_attempt (
  id bigserial primary key,
  at timestamptz not null default now(),
  ip_hash text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{24}$'),
  email_hash text check (email_hash is null or email_hash ~ '^[0-9a-f]{64}$'),
  outcome text not null check (outcome in (
    'enlace', 'creada', 'limite_ip', 'limite_correo', 'limite_global', 'desechable', 'prueba_repetida', 'no_invitado'
  ))
);
create index if not exists signup_attempt_at_idx on app.signup_attempt (at desc);
create index if not exists signup_attempt_ip_idx on app.signup_attempt (ip_hash, at desc);
create index if not exists signup_attempt_email_idx on app.signup_attempt (email_hash, at desc);

revoke all on app.trial_ledger, app.signup_attempt from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_app') then
    execute 'revoke all on app.trial_ledger, app.signup_attempt from eat4fun_app';
  end if;
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    execute 'grant select, insert on app.trial_ledger to eat4fun_web';
    execute 'grant select, insert on app.signup_attempt to eat4fun_web';
    execute 'grant usage on sequence app.signup_attempt_id_seq to eat4fun_web';
  end if;
end $$;

-- Pagos: el reembolso descuenta los días comprados (queda auditado como acción del sistema).
alter table app.admin_audit drop constraint if exists admin_audit_action_check;
alter table app.admin_audit add constraint admin_audit_action_check check (action in (
  'habilitar_dias', 'habilitar_sin_vencimiento', 'pausar', 'editar_nota', 'config_comercial',
  'invitar_beta', 'revocar_invitacion', 'extender_prueba', 'descontar_reembolso'
));
