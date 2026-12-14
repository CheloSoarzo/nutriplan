-- Fase C4.3: panel de administración y tope de IA por grupo.
-- El servidor lee totales de grupos (sin datos personales de salud) con el rol con que se conecta. Si producción
-- usa eat4fun_web (no dueño de las tablas), necesita una política de solo lectura explícita, porque las tablas de
-- grupos tienen FORCE ROW LEVEL SECURITY. eat4fun_app (rol de cada persona) NO recibe nada nuevo.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    execute 'drop policy if exists web_admin_read on app.household';
    execute 'create policy web_admin_read on app.household for select to eat4fun_web using (true)';
    execute 'drop policy if exists web_admin_read on app.household_member';
    execute 'create policy web_admin_read on app.household_member for select to eat4fun_web using (true)';
    execute 'drop policy if exists web_admin_read on app.household_invite';
    execute 'create policy web_admin_read on app.household_invite for select to eat4fun_web using (true)';
    execute 'grant select on app.ai_usage to eat4fun_web';
    execute 'drop policy if exists web_admin_read on app.ai_usage';
    execute 'create policy web_admin_read on app.ai_usage for select to eat4fun_web using (true)';
  end if;
end $$;

-- Búsqueda y filtros del panel con 10.000+ cuentas: fecha de creación (ya en 019) y estado de habilitación.
create index if not exists account_access_paid_idx on app.account_access (status, paid_until);
create index if not exists household_tier_idx on app.household (tier);
create index if not exists ai_usage_user_at_idx on app.ai_usage (user_id, at);
create index if not exists household_member_user_idx on app.household_member (user_id, status);

-- Modalidad del grupo (preparación comercial, sin cobros): quien administra elige Dúo o Familia. No se puede bajar a
-- una capacidad menor que las personas activas (nadie queda fuera ni se borra nada por cambiar de modalidad).
create or replace function app.set_household_tier(hid uuid, p_tier text, p_capacity int, p_config int) returns text
  language plpgsql security definer set search_path = app, pg_temp as $$
declare n int;
begin
  if p_tier not in ('duo', 'familia') or p_capacity < 2 or p_capacity > 12 then return 'invalida'; end if;
  perform 1 from app.household where id = hid for update;
  if not app.is_household_owner(hid) then return 'no_propietario'; end if;
  select count(*) into n from app.household_member where household_id = hid and status = 'activo';
  if n > p_capacity then return 'sobre_capacidad'; end if;
  update app.household set tier = p_tier, capacity = p_capacity, config_version = p_config, version = version + 1, updated_at = now() where id = hid;
  perform app.hh_audit(hid, 'cambiar_modalidad', jsonb_build_object('tier', p_tier, 'capacidad', p_capacity));
  return 'ok';
end $$;
revoke all on function app.set_household_tier(uuid, text, int, int) from public;
grant execute on function app.set_household_tier(uuid, text, int, int) to eat4fun_app;
