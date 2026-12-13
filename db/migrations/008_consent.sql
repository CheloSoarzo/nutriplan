-- Consentimientos versionados por persona (P0-5, SEG-02). Registro solo de anexar: cada aceptación o revocación
-- es una fila nueva con su fecha y versión del texto; el estado vigente es la última fila de cada tipo.
-- Tipos:
--   datos_salud: tratar los datos de salud y de cuerpo que pide el perfil (obligatorio para usar el plan).
--   ia_nube:     enviar el mensaje y el contexto mínimo al proveedor de IA en la nube (opcional).
create table if not exists app.consent (
  id bigserial primary key,
  user_id text not null references "user" ("id") on delete cascade,
  kind text not null check (kind in ('datos_salud', 'ia_nube')),
  version text not null check (length(version) between 1 and 40),
  granted boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists consent_user_kind_idx on app.consent (user_id, kind, created_at desc);

alter table app.consent enable row level security;
alter table app.consent force row level security;
drop policy if exists own_rows on app.consent;
create policy own_rows on app.consent to eat4fun_app
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());
-- Sin update ni delete para la persona: el historial no se reescribe (se borra completo con la cuenta).
grant select, insert on app.consent to eat4fun_app;
grant usage on sequence app.consent_id_seq to eat4fun_app;
