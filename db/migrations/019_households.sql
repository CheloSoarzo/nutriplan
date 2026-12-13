-- Fase C4.1 (0.9.0-c4): grupos («Comamos juntos»), integrantes, invitaciones, permisos y consentimiento.
-- Principios:
-- - Cada persona conserva su cuenta, su diario, sus objetivos y su perfil. Un grupo NO da acceso a datos privados:
--   las políticas own_rows existentes no cambian. Lo compartido vive en tablas propias del grupo.
-- - Solo adultos con cuenta propia (se valida en el servidor con el perfil de la persona antes de aceptar).
-- - Una persona pertenece como máximo a un grupo activo.
-- - Las operaciones de estructura (crear, aceptar invitación, salir, transferir, quitar, eliminar) son funciones
--   SECURITY DEFINER con validación explícita de quien llama (app.current_user_id()) y candado sobre el grupo, para
--   que dos aceptaciones simultáneas no superen la capacidad.
-- - El token y el código de invitación se guardan solo como hash (SHA-256 calculado en el servidor).
-- - El «perfil de planificación» es un resumen mínimo que cada persona publica con su consentimiento (objetivos por
--   tipo de día, alimentos que no puede comer, equipamiento). Lo lee solo el servidor, mediante una función que
--   exige membresía activa y consentimiento vigente; la API nunca lo devuelve a otros integrantes.
-- Solo crea tablas y funciones nuevas; no cambia filas existentes.

create table if not exists app.household (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  -- Sin FK: al borrar la cuenta del propietario, el disparador de abajo traspasa la propiedad o borra el grupo.
  owner_id text not null,
  tier text not null default 'duo' check (tier ~ '^[a-z_]{2,20}$'),
  capacity integer not null check (capacity between 1 and 12),
  -- Estado comercial preparado, sin cobros: sin_suscripcion hasta que se habilite la venta de modalidades.
  subscription_status text not null default 'sin_suscripcion'
    check (subscription_status in ('sin_suscripcion', 'prueba', 'activa', 'vencida', 'cancelada')),
  subscription_until timestamptz,
  config_version integer,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists household_owner_idx on app.household (owner_id);
create index if not exists household_created_idx on app.household (created_at desc);

create table if not exists app.household_member (
  household_id uuid not null references app.household (id) on delete cascade,
  user_id text not null references "user" ("id") on delete cascade,
  role text not null check (role in ('propietario', 'integrante')),
  status text not null default 'activo' check (status in ('activo', 'salio', 'quitado')),
  -- Nombre que ven los demás (la persona lo elige; no se usa el nombre de la cuenta ni el correo).
  display_name text not null check (length(btrim(display_name)) between 1 and 40),
  -- Consentimiento para que el servidor use su perfil de planificación en el grupo (revocable).
  consent_version text check (consent_version is null or length(consent_version) <= 20),
  consent_at timestamptz,
  -- Privacidad (las decide cada persona; por defecto, no compartir).
  share_portions boolean not null default false,
  share_trainings boolean not null default false,
  include_individual boolean not null default false,
  -- Permisos sobre lo compartido (los fija el propietario).
  can_edit_shopping boolean not null default true,
  can_edit_pantry boolean not null default true,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  version integer not null default 1 check (version >= 1),
  primary key (household_id, user_id)
);
create unique index if not exists household_member_one_active on app.household_member (user_id) where status = 'activo';
create index if not exists household_member_hh_idx on app.household_member (household_id, status);

create table if not exists app.household_invite (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references app.household (id) on delete cascade,
  created_by text references "user" ("id") on delete set null,
  channel text not null check (channel in ('correo', 'enlace', 'codigo')),
  -- Solo para invitaciones por correo: la cuenta que acepta debe tener ese correo.
  email text check (email is null or (length(email) between 3 and 254 and email = lower(email))),
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  code_hash text unique check (code_hash is null or code_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  accepted_at timestamptz,
  accepted_by text references "user" ("id") on delete set null,
  created_at timestamptz not null default now(),
  check (expires_at > created_at and expires_at <= created_at + interval '15 days')
);
create index if not exists household_invite_hh_idx on app.household_invite (household_id, created_at desc);

create table if not exists app.household_planning_profile (
  user_id text primary key references "user" ("id") on delete cascade,
  profile jsonb not null,
  updated_at timestamptz not null default now()
);

-- Acciones sensibles del grupo. Sin datos de salud: quién, qué y cuándo.
create table if not exists app.household_audit (
  id bigserial primary key,
  household_id uuid not null,
  actor_id text references "user" ("id") on delete set null,
  action text not null check (length(action) between 1 and 40),
  detail jsonb,
  at timestamptz not null default now()
);
create index if not exists household_audit_hh_idx on app.household_audit (household_id, at desc);

-- ---------- RLS ----------
alter table app.household enable row level security;
alter table app.household force row level security;
alter table app.household_member enable row level security;
alter table app.household_member force row level security;
alter table app.household_invite enable row level security;
alter table app.household_invite force row level security;
alter table app.household_planning_profile enable row level security;
alter table app.household_planning_profile force row level security;
alter table app.household_audit enable row level security;
alter table app.household_audit force row level security;

-- Las funciones SECURITY DEFINER corren como el dueño de las tablas (quien migra). Con FORCE RLS necesitan una
-- política propia (mismo patrón que 007). eat4fun_app no recibe esta política.
do $$ begin
  execute 'drop policy if exists owner_all on app.household';
  execute format('create policy owner_all on app.household to %I using (true) with check (true)', current_user);
  execute 'drop policy if exists owner_all on app.household_member';
  execute format('create policy owner_all on app.household_member to %I using (true) with check (true)', current_user);
  execute 'drop policy if exists owner_all on app.household_invite';
  execute format('create policy owner_all on app.household_invite to %I using (true) with check (true)', current_user);
  execute 'drop policy if exists owner_all on app.household_planning_profile';
  execute format('create policy owner_all on app.household_planning_profile to %I using (true) with check (true)', current_user);
  execute 'drop policy if exists owner_all on app.household_audit';
  execute format('create policy owner_all on app.household_audit to %I using (true) with check (true)', current_user);
end $$;

create or replace function app.is_household_member(hid uuid) returns boolean
  language sql stable security definer set search_path = app, pg_temp as $$
  select exists (select 1 from app.household_member m join app.household h on h.id = m.household_id
                 where m.household_id = hid and m.user_id = app.current_user_id() and m.status = 'activo')
$$;
create or replace function app.is_household_owner(hid uuid) returns boolean
  language sql stable security definer set search_path = app, pg_temp as $$
  select exists (select 1 from app.household_member m
                 where m.household_id = hid and m.user_id = app.current_user_id() and m.status = 'activo' and m.role = 'propietario')
$$;
create or replace function app.my_household() returns uuid
  language sql stable security definer set search_path = app, pg_temp as $$
  select household_id from app.household_member where user_id = app.current_user_id() and status = 'activo'
$$;

-- Grupo: lo ven sus integrantes activos; nadie lo inserta ni borra directo (funciones).
drop policy if exists members_read on app.household;
create policy members_read on app.household for select to eat4fun_app using (app.is_household_member(id));

-- Integrantes: se ven entre sí (nombre visible, rol, permisos), nada de su perfil. Cada persona cambia sus propias
-- opciones de privacidad; el propietario, los permisos de los demás (el disparador controla qué columnas).
drop policy if exists members_read on app.household_member;
create policy members_read on app.household_member for select to eat4fun_app using (app.is_household_member(household_id));
drop policy if exists self_or_owner_update on app.household_member;
create policy self_or_owner_update on app.household_member for update to eat4fun_app
  using (status = 'activo' and (user_id = app.current_user_id() or app.is_household_owner(household_id)))
  with check (status = 'activo' and (user_id = app.current_user_id() or app.is_household_owner(household_id)));

create or replace function app.household_member_guard() returns trigger
  language plpgsql set search_path = app, pg_temp as $$
begin
  if current_user <> 'eat4fun_app' then
    return new; -- funciones del dueño (estructura)
  end if;
  if new.household_id <> old.household_id or new.user_id <> old.user_id or new.role <> old.role
     or new.status <> old.status or new.joined_at <> old.joined_at or new.left_at is distinct from old.left_at then
    raise exception 'campo protegido' using errcode = '42501';
  end if;
  if old.user_id = app.current_user_id() then
    if new.can_edit_shopping <> old.can_edit_shopping or new.can_edit_pantry <> old.can_edit_pantry then
      if not app.is_household_owner(old.household_id) then
        raise exception 'solo el propietario cambia permisos' using errcode = '42501';
      end if;
    end if;
  else
    -- El propietario solo cambia permisos sobre lo compartido de otra persona, nunca su privacidad ni su nombre.
    if new.display_name <> old.display_name or new.share_portions <> old.share_portions
       or new.share_trainings <> old.share_trainings or new.include_individual <> old.include_individual
       or new.consent_version is distinct from old.consent_version or new.consent_at is distinct from old.consent_at then
      raise exception 'la privacidad la decide cada persona' using errcode = '42501';
    end if;
  end if;
  new.version := old.version + 1;
  return new;
end $$;
drop trigger if exists household_member_guard on app.household_member;
create trigger household_member_guard before update on app.household_member
  for each row execute function app.household_member_guard();

-- Invitaciones: solo el propietario las ve, crea y revoca. Aceptar es una función (la persona invitada aún no es
-- integrante y no puede leerlas).
drop policy if exists owner_manage on app.household_invite;
drop policy if exists owner_read on app.household_invite;
create policy owner_read on app.household_invite for select to eat4fun_app using (app.is_household_owner(household_id));
drop policy if exists owner_create on app.household_invite;
create policy owner_create on app.household_invite for insert to eat4fun_app
  with check (app.is_household_owner(household_id) and created_by = app.current_user_id()
              and accepted_at is null and accepted_by is null and revoked_at is null);
-- Revocar: el propietario solo puede escribir revoked_at (permiso por columna, abajo) de una invitación sin usar.
drop policy if exists owner_revoke on app.household_invite;
create policy owner_revoke on app.household_invite for update to eat4fun_app
  using (app.is_household_owner(household_id) and accepted_at is null)
  with check (app.is_household_owner(household_id) and accepted_at is null);

-- Perfil de planificación: solo la propia persona lo escribe y lo lee.
drop policy if exists own_rows on app.household_planning_profile;
create policy own_rows on app.household_planning_profile to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());

-- Auditoría: la ven los integrantes de ese grupo; se escribe con funciones o por el servidor como integrante.
drop policy if exists members_read on app.household_audit;
create policy members_read on app.household_audit for select to eat4fun_app using (app.is_household_member(household_id));
drop policy if exists members_write on app.household_audit;
create policy members_write on app.household_audit for insert to eat4fun_app
  with check (app.is_household_member(household_id) and actor_id = app.current_user_id());

grant select on app.household_member to eat4fun_app;
grant update (display_name, consent_version, consent_at, share_portions, share_trainings, include_individual,
  can_edit_shopping, can_edit_pantry) on app.household_member to eat4fun_app;
grant select on app.household to eat4fun_app;
grant select, insert on app.household_invite to eat4fun_app;
grant update (revoked_at) on app.household_invite to eat4fun_app;
grant select, insert, update, delete on app.household_planning_profile to eat4fun_app;
grant select, insert on app.household_audit to eat4fun_app;

-- ---------- Funciones de estructura ----------

create or replace function app.hh_audit(hid uuid, act text, det jsonb default null) returns void
  language sql security definer set search_path = app, pg_temp as $$
  insert into app.household_audit (household_id, actor_id, action, detail) values (hid, app.current_user_id(), act, det)
$$;
revoke all on function app.hh_audit(uuid, text, jsonb) from public;

create or replace function app.create_household(p_name text, p_display text, p_tier text, p_capacity int, p_config int)
  returns uuid language plpgsql security definer set search_path = app, pg_temp as $$
declare me text := app.current_user_id(); hid uuid;
begin
  if me is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  if exists (select 1 from app.household_member where user_id = me and status = 'activo') then
    raise exception 'ya_en_grupo' using errcode = 'P0001';
  end if;
  insert into app.household (name, owner_id, tier, capacity, config_version)
    values (btrim(p_name), me, p_tier, p_capacity, p_config) returning id into hid;
  insert into app.household_member (household_id, user_id, role, display_name)
    values (hid, me, 'propietario', btrim(p_display));
  perform app.hh_audit(hid, 'crear_grupo', jsonb_build_object('tier', p_tier, 'capacidad', p_capacity));
  return hid;
end $$;

-- Vista previa de una invitación: sin correos ni datos de integrantes, solo lo necesario para decidir.
create or replace function app.household_invite_preview(p_token_hash text, p_code_hash text)
  returns table (household_name text, owner_name text, capacity int, members int, expires_at timestamptz, state text, channel text)
  language plpgsql stable security definer set search_path = app, pg_temp as $$
declare inv app.household_invite; hh app.household;
begin
  select * into inv from app.household_invite i
    where (p_token_hash is not null and i.token_hash = p_token_hash) or (p_code_hash is not null and i.code_hash = p_code_hash);
  if not found then return; end if;
  select * into hh from app.household where id = inv.household_id;
  return query select hh.name,
    (select m.display_name from app.household_member m where m.household_id = hh.id and m.role = 'propietario' and m.status = 'activo'),
    hh.capacity,
    (select count(*)::int from app.household_member m where m.household_id = hh.id and m.status = 'activo'),
    inv.expires_at,
    case when inv.accepted_at is not null then 'usada' when inv.revoked_at is not null then 'revocada'
         when inv.expires_at <= now() then 'vencida' else 'vigente' end,
    inv.channel;
end $$;

-- Aceptar: candado sobre el grupo → capacidad y un solo uso garantizados aunque lleguen dos aceptaciones a la vez.
create or replace function app.accept_household_invite(p_token_hash text, p_code_hash text, p_display text, p_consent text)
  returns text language plpgsql security definer set search_path = app, pg_temp as $$
declare me text := app.current_user_id(); inv app.household_invite; hh app.household; n int; my_email text;
begin
  if me is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  select * into inv from app.household_invite i
    where (p_token_hash is not null and i.token_hash = p_token_hash) or (p_code_hash is not null and i.code_hash = p_code_hash);
  if not found then return 'no_existe'; end if;
  select * into hh from app.household where id = inv.household_id for update;
  -- Releer la invitación ya con el candado del grupo tomado.
  select * into inv from app.household_invite where id = inv.id for update;
  if inv.accepted_at is not null then return 'usada'; end if;
  if inv.revoked_at is not null then return 'revocada'; end if;
  if inv.expires_at <= now() then return 'vencida'; end if;
  if inv.channel = 'correo' then
    select lower(email) into my_email from public."user" where id = me;
    if my_email is distinct from inv.email then return 'correo_distinto'; end if;
  end if;
  if exists (select 1 from app.household_member where user_id = me and status = 'activo') then return 'ya_en_grupo'; end if;
  select count(*) into n from app.household_member where household_id = hh.id and status = 'activo';
  if n >= hh.capacity then return 'lleno'; end if;
  insert into app.household_member (household_id, user_id, role, display_name, consent_version, consent_at)
    values (hh.id, me, 'integrante', btrim(p_display), p_consent, case when p_consent is null then null else now() end)
    on conflict (household_id, user_id) do update set status = 'activo', role = 'integrante', display_name = excluded.display_name,
      consent_version = excluded.consent_version, consent_at = excluded.consent_at, left_at = null, joined_at = now(),
      share_portions = false, share_trainings = false, include_individual = false,
      version = app.household_member.version + 1;
  update app.household_invite set accepted_at = now(), accepted_by = me where id = inv.id;
  perform app.hh_audit(hh.id, 'aceptar_invitacion', jsonb_build_object('canal', inv.channel));
  return 'ok';
end $$;

create or replace function app.leave_household(hid uuid) returns text
  language plpgsql security definer set search_path = app, pg_temp as $$
declare me text := app.current_user_id(); mine app.household_member; others int;
begin
  perform 1 from app.household where id = hid for update;
  select * into mine from app.household_member where household_id = hid and user_id = me and status = 'activo';
  if not found then return 'no_integrante'; end if;
  select count(*) into others from app.household_member where household_id = hid and status = 'activo' and user_id <> me;
  if mine.role = 'propietario' and others > 0 then return 'transferir_primero'; end if;
  perform app.hh_audit(hid, 'salir_del_grupo', null);
  if mine.role = 'propietario' then
    delete from app.household where id = hid; -- era la única persona: el grupo y lo compartido se borran
    delete from app.household_planning_profile where user_id = me;
    return 'grupo_eliminado';
  end if;
  update app.household_member set status = 'salio', left_at = now() where household_id = hid and user_id = me;
  delete from app.household_planning_profile where user_id = me;
  return 'ok';
end $$;

create or replace function app.transfer_household(hid uuid, new_owner text) returns text
  language plpgsql security definer set search_path = app, pg_temp as $$
declare me text := app.current_user_id();
begin
  perform 1 from app.household where id = hid for update;
  if not app.is_household_owner(hid) then return 'no_propietario'; end if;
  if new_owner = me then return 'ya_es_propietario'; end if;
  if not exists (select 1 from app.household_member where household_id = hid and user_id = new_owner and status = 'activo') then
    return 'no_integrante';
  end if;
  update app.household_member set role = 'integrante' where household_id = hid and user_id = me;
  update app.household_member set role = 'propietario' where household_id = hid and user_id = new_owner;
  update app.household set owner_id = new_owner, version = version + 1, updated_at = now() where id = hid;
  perform app.hh_audit(hid, 'transferir_propiedad', null);
  return 'ok';
end $$;

create or replace function app.remove_household_member(hid uuid, member text) returns text
  language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform 1 from app.household where id = hid for update;
  if not app.is_household_owner(hid) then return 'no_propietario'; end if;
  if member = app.current_user_id() then return 'no_a_si_mismo'; end if;
  update app.household_member set status = 'quitado', left_at = now()
    where household_id = hid and user_id = member and status = 'activo';
  if not found then return 'no_integrante'; end if;
  perform app.hh_audit(hid, 'quitar_integrante', null);
  return 'ok';
end $$;

create or replace function app.delete_household(hid uuid) returns text
  language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform 1 from app.household where id = hid for update;
  if not app.is_household_owner(hid) then return 'no_propietario'; end if;
  perform app.hh_audit(hid, 'eliminar_grupo', null);
  delete from app.household where id = hid;
  return 'ok';
end $$;

-- Perfiles de planificación de quienes dieron su consentimiento, solo para un integrante activo del grupo.
-- El servidor los usa para calcular; nunca los devuelve a otra persona.
create or replace function app.household_profiles(hid uuid)
  returns table (user_id text, display_name text, role text, profile jsonb, updated_at timestamptz,
                 share_portions boolean, share_trainings boolean, include_individual boolean, consented boolean)
  language sql stable security definer set search_path = app, pg_temp as $$
  select m.user_id, m.display_name, m.role,
         case when m.consent_at is not null then p.profile else null end,
         case when m.consent_at is not null then p.updated_at else null end,
         m.share_portions, m.share_trainings, m.include_individual, m.consent_at is not null
    from app.household_member m
    left join app.household_planning_profile p on p.user_id = m.user_id
   where m.household_id = hid and m.status = 'activo' and app.is_household_member(hid)
   order by m.joined_at
$$;

-- Si se borra la cuenta del propietario, la propiedad pasa a quien lleva más tiempo; si no queda nadie, el grupo se
-- borra. Nunca queda un grupo sin propietario.
create or replace function app.household_owner_gone() returns trigger
  language plpgsql security definer set search_path = app, pg_temp as $$
declare heir text;
begin
  if old.role <> 'propietario' or old.status <> 'activo' then return old; end if;
  if not exists (select 1 from app.household where id = old.household_id) then return old; end if;
  select user_id into heir from app.household_member
    where household_id = old.household_id and status = 'activo' and user_id <> old.user_id order by joined_at limit 1;
  if heir is null then
    delete from app.household where id = old.household_id;
  else
    update app.household_member set role = 'propietario' where household_id = old.household_id and user_id = heir;
    update app.household set owner_id = heir, version = version + 1, updated_at = now() where id = old.household_id;
    insert into app.household_audit (household_id, actor_id, action) values (old.household_id, null, 'propiedad_por_cuenta_eliminada');
  end if;
  return old;
end $$;
drop trigger if exists household_owner_gone on app.household_member;
create trigger household_owner_gone after delete on app.household_member
  for each row execute function app.household_owner_gone();

revoke all on function app.is_household_member(uuid) from public;
revoke all on function app.is_household_owner(uuid) from public;
revoke all on function app.my_household() from public;
revoke all on function app.household_member_guard() from public;
revoke all on function app.household_owner_gone() from public;
revoke all on function app.create_household(text, text, text, int, int) from public;
revoke all on function app.household_invite_preview(text, text) from public;
revoke all on function app.accept_household_invite(text, text, text, text) from public;
revoke all on function app.leave_household(uuid) from public;
revoke all on function app.transfer_household(uuid, text) from public;
revoke all on function app.remove_household_member(uuid, text) from public;
revoke all on function app.delete_household(uuid) from public;
revoke all on function app.household_profiles(uuid) from public;
grant execute on function app.is_household_member(uuid), app.is_household_owner(uuid), app.my_household(),
  app.create_household(text, text, text, int, int), app.household_invite_preview(text, text),
  app.accept_household_invite(text, text, text, text), app.leave_household(uuid), app.transfer_household(uuid, text),
  app.remove_household_member(uuid, text), app.delete_household(uuid), app.household_profiles(uuid)
  to eat4fun_app;

-- ---------- Modalidades comerciales (configuración versionada, sin cobros) ----------
-- Cada cambio crea una versión nueva; la vigente es la de mayor número. Solo la administración (servidor) la lee y
-- escribe: eat4fun_app no tiene permisos.
create table if not exists app.commercial_config (
  version integer primary key check (version >= 1),
  config jsonb not null,
  note text check (note is null or length(note) <= 200),
  created_by text,
  created_at timestamptz not null default now()
);
revoke all on app.commercial_config from eat4fun_app;

-- ---------- Métricas de producto (eventos reales, sin datos de salud) ----------
create table if not exists app.product_event (
  id bigserial primary key,
  at timestamptz not null default now(),
  kind text not null check (kind ~ '^[a-z_]{3,40}$'),
  user_hash text check (user_hash is null or length(user_hash) between 4 and 64),
  household_hash text check (household_hash is null or length(household_hash) between 4 and 64)
);
create index if not exists product_event_kind_at_idx on app.product_event (kind, at);
create index if not exists product_event_at_idx on app.product_event (at);
revoke all on app.product_event from eat4fun_app;

-- Panel de cuentas: orden por fecha de creación y búsqueda por correo y nombre sin leer todo en memoria.
create index if not exists user_created_idx on "user" ("createdAt" desc, id);
create index if not exists user_email_lower_idx on "user" (lower(email));
create index if not exists account_access_status_idx on app.account_access (status);

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'eat4fun_web') then
    grant select, insert on app.commercial_config to eat4fun_web;
    grant select, insert on app.product_event to eat4fun_web;
    grant usage, select on sequence app.product_event_id_seq to eat4fun_web;
    grant select on app.household, app.household_member, app.household_invite to eat4fun_web;
  end if;
end $$;
