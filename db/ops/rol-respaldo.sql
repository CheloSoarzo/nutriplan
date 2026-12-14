-- Rol de respaldo de solo lectura (puesta en marcha, punto 4). Ejecutar UNA vez como superusuario por el socket local:
--   docker compose exec -T <servicio-postgres> psql -U postgres -d eat4fun -v ON_ERROR_STOP=1 < db/ops/rol-respaldo.sql
-- Ensayado el 13/12/2026 en una copia aislada con los roles de producción (procedimiento de puesta en marcha, fuera del repositorio):
-- ninguna escritura posible (insert, update, delete, truncate, create, objetos grandes, tablas temporales, secuencias,
-- grant). Lee todo, también las tablas con FORCE RLS, para que pg_dump funcione.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'eat4fun_backup') then
    -- Sin contraseña: solo entra por el socket local del contenedor (pg_hba rechaza TCP para este rol).
    create role eat4fun_backup login bypassrls connection limit 2;
  end if;
end $$;
alter role eat4fun_backup password null;
grant pg_read_all_data to eat4fun_backup;
-- Capa extra: sus transacciones parten en solo lectura (no es el candado principal: los permisos lo son).
alter role eat4fun_backup set default_transaction_read_only = on;
-- Objetos grandes y tablas temporales: PostgreSQL los permite a todos por defecto; eat4fun no los usa.
revoke execute on function lo_create(oid), lo_creat(integer), lo_from_bytea(oid, bytea), lo_import(text), lo_import(text, oid) from public;
revoke temporary on database eat4fun from public;
grant temporary on database eat4fun to eat4fun_web;
commit;
-- Verificación (debe decir: f|f|f|t|t)
select has_table_privilege('eat4fun_backup', 'app.user_state', 'insert'),
       has_database_privilege('eat4fun_backup', 'eat4fun', 'temporary'),
       has_function_privilege('eat4fun_backup', 'lo_create(oid)', 'execute'),
       rolbypassrls, pg_has_role('eat4fun_backup', 'pg_read_all_data', 'member')
  from pg_roles where rolname = 'eat4fun_backup';
