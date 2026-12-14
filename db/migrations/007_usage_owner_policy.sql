-- SEG-08 (auditoría 13/12/2026): app.usage_lines es SECURITY DEFINER y lee app.ai_usage, que tiene FORCE RLS.
-- Sin una política para el dueño de la función, solo funcionaba si el dueño era superusuario: con un dueño
-- sin privilegios devolvía 0 filas y el tope de presupuesto de IA dejaba de cortar.
-- Esta política deja que SOLO el rol dueño (quien corre las migraciones y es dueño de la función) lea las filas;
-- eat4fun_app (rol de cada persona) sigue viendo solo lo suyo. No borra ni cambia datos.
do $$ begin
  execute 'drop policy if exists owner_totals on app.ai_usage';
  execute format('create policy owner_totals on app.ai_usage for select to %I using (true)', current_user);
end $$;

-- El rol con que se conecta producción (si existe) necesita ejecutar la función para leer el total del mes.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    grant execute on function app.usage_lines(timestamptz) to eat4fun_web;
  end if;
end $$;
