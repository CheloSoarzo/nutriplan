-- Fase D: límite de intentos de invitación persistente (antes estaba en memoria y se perdía al reiniciar o con
-- más de un proceso). Solo guarda quién intentó y cuándo: nunca el código ni el token probados.
create table if not exists app.invite_attempt (
  id bigserial primary key,
  user_id text not null references "user"(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists invite_attempt_user_at on app.invite_attempt (user_id, at desc);

alter table app.invite_attempt enable row level security;
alter table app.invite_attempt force row level security;
do $$ begin
  execute format('drop policy if exists owner_all on app.invite_attempt');
  execute format('create policy owner_all on app.invite_attempt to %I using (true) with check (true)', current_user);
end $$;
-- Cada persona solo ve e inserta sus propios intentos (no puede borrarlos para saltarse el límite).
drop policy if exists own_attempts on app.invite_attempt;
create policy own_attempts on app.invite_attempt for select to eat4fun_app using (user_id = app.current_user_id());
drop policy if exists own_attempts_insert on app.invite_attempt;
create policy own_attempts_insert on app.invite_attempt for insert to eat4fun_app with check (user_id = app.current_user_id());
grant select, insert on app.invite_attempt to eat4fun_app;
grant usage on sequence app.invite_attempt_id_seq to eat4fun_app;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    execute 'grant select, insert, delete on app.invite_attempt to eat4fun_web';
    execute 'grant usage on sequence app.invite_attempt_id_seq to eat4fun_web';
    execute 'drop policy if exists web_all on app.invite_attempt';
    execute 'create policy web_all on app.invite_attempt to eat4fun_web using (true) with check (true)';
  end if;
end $$;
