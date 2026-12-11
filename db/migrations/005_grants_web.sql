-- Producción se conecta como eat4fun_web (no es dueño de las tablas; permisos por tabla). Las tablas de 003 y 004
-- necesitan permisos explícitos para ese rol. En desarrollo el rol no existe y esto no hace nada.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    grant usage on schema app to eat4fun_web;
    grant select, insert, update on app.account_access to eat4fun_web;
    grant select, insert, update on app.payment to eat4fun_web;
    grant usage, select on sequence app.payment_id_seq to eat4fun_web;
  end if;
end $$;
