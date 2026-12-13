-- Fase E (respaldos): registro de bajas. Al restaurar un respaldo anterior a una eliminación de cuenta, la cuenta
-- volvería a existir. Este registro guarda SOLO la huella SHA-256 del id interno (aleatorio) de la cuenta eliminada
-- y la fecha: ni nombre, ni correo, ni datos de salud. Tras restaurar se ejecuta db/ops/reaplicar-bajas.sql con el
-- registro más reciente (exportado aparte en cada respaldo), que vuelve a eliminar esas cuentas.
-- Se conserva 60 días (más que la retención de respaldos, 14 días): db/ops/retencion.sql.
create table if not exists app.deletion_ledger (
  id_hash text primary key check (id_hash ~ '^[0-9a-f]{64}$'),
  deleted_at timestamptz not null default now()
);
create index if not exists deletion_ledger_at_idx on app.deletion_ledger (deleted_at);

-- Huella del id de una cuenta (misma fórmula en la app, en SQL y en la restauración).
create or replace function app.account_id_hash(uid text) returns text
  language sql immutable strict set search_path = pg_catalog as $$
  select encode(sha256(convert_to(uid, 'UTF8')), 'hex')
$$;

revoke all on app.deletion_ledger from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_app') then
    execute 'revoke all on app.deletion_ledger from eat4fun_app';
  end if;
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    execute 'grant select, insert on app.deletion_ledger to eat4fun_web';
  end if;
end $$;
