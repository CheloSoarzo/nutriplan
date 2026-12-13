-- Fase E2 (BD-3): permisos completos y reproducibles para el rol de conexión de la app (eat4fun_web).
-- El ensayo de migraciones en una copia aislada mostró que, con una base creada solo con las migraciones, eat4fun_web
-- no podía usar las tablas de Better Auth (verification, session, account, "user"): en producción esos permisos se
-- habrían dado a mano (no verificado). Aquí quedan escritos. GRANT es idempotente: aplicarlo donde ya existen no cambia
-- nada. Las tablas con datos de la persona se siguen usando con SET LOCAL ROLE eat4fun_app (RLS); eat4fun_web no recibe
-- permisos amplios sobre ellas. En desarrollo, sin el rol, no hace nada.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    grant usage on schema public to eat4fun_web;
    grant select, insert, update, delete on public."user", public.session, public.account, public.verification to eat4fun_web;
    grant usage on schema app to eat4fun_web;
    -- Pertenencia necesaria para SET LOCAL ROLE eat4fun_app. Si el dueño no puede darla, se avisa y se sigue: la
    -- revisión del servidor lo comprueba con pg_has_role (docs/operacion/respaldos.md).
    begin
      grant eat4fun_app to eat4fun_web;
    exception when insufficient_privilege then
      raise notice 'No se pudo dar eat4fun_app a eat4fun_web: hacerlo con un superusuario.';
    end;
  end if;
end $$;
