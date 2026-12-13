-- Fase E (seguridad antes del lanzamiento): registro de auditoría de acciones administrativas.
-- Qué se guarda: quién (id y correo de la cuenta de administración, o «sistema:…»), cuándo, qué acción, sobre qué
-- cuenta (solo su id), resultado y un detalle acotado (estado anterior/nuevo, días, versión). NO se guarda
-- información clínica, notas libres, contraseñas, tokens ni contenido nutricional.
-- Solo se agrega: no se puede editar ni borrar desde la app. Se conserva 24 meses (db/ops/retencion.sql).
create table if not exists app.admin_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id text,
  actor text not null check (actor ~ '^(admin:[^[:space:]]{3,254}|sistema:[a-z_]{2,40})$'),
  action text not null check (action in (
    'habilitar_dias', 'habilitar_sin_vencimiento', 'pausar', 'editar_nota', 'config_comercial'
  )),
  target_user_id text,
  result text not null check (result in ('ok', 'error', 'rechazado')),
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object' and pg_column_size(detail) <= 1024)
);
create index if not exists admin_audit_at_idx on app.admin_audit (at desc);
create index if not exists admin_audit_target_idx on app.admin_audit (target_user_id, at desc);

-- Inmutable: nadie la edita; solo se borra lo que superó los 24 meses de retención.
create or replace function app.admin_audit_immutable() returns trigger
  language plpgsql set search_path = app, pg_temp as $$
begin
  if tg_op = 'DELETE' and old.at < now() - interval '24 months' then return old; end if;
  raise exception 'app.admin_audit solo admite agregar registros (% bloqueado)', tg_op;
end $$;
drop trigger if exists admin_audit_immutable on app.admin_audit;
create trigger admin_audit_immutable before update or delete on app.admin_audit
  for each row execute function app.admin_audit_immutable();

create or replace function app.admin_audit_no_truncate() returns trigger
  language plpgsql set search_path = app, pg_temp as $$
begin
  raise exception 'app.admin_audit no se puede vaciar';
end $$;
drop trigger if exists admin_audit_no_truncate on app.admin_audit;
create trigger admin_audit_no_truncate before truncate on app.admin_audit
  for each statement execute function app.admin_audit_no_truncate();

-- Ningún rol personal (eat4fun_app) la ve. El servidor (eat4fun_web, si existe) solo agrega y lee.
revoke all on app.admin_audit from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_app') then
    execute 'revoke all on app.admin_audit from eat4fun_app';
  end if;
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    execute 'revoke all on app.admin_audit from eat4fun_web';
    execute 'grant select, insert on app.admin_audit to eat4fun_web';
  end if;
end $$;
