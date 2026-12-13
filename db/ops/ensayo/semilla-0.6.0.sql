-- Datos SINTÉTICOS con la forma de producción 0.6.0 (migraciones 001–006), para ensayar las migraciones 007–022, el
-- respaldo y la restauración en una base aislada (fase E2). Ningún dato real: correos @ensayo.invalid, textos genéricos.
-- Ejecutar como superusuario (las tablas app.* tienen FORCE RLS):  psql -v n=5000 -f semilla-0.6.0.sql
\if :{?n} \else \set n 5000 \endif
begin;
insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
select 'ens_' || g, 'Persona ' || g, 'persona' || g || '@ensayo.invalid', true, now() - (g % 60) * interval '1 day', now()
  from generate_series(1, :n) g;
insert into account (id, "accountId", "providerId", "userId", "accessToken", "refreshToken", "idToken", "createdAt", "updatedAt")
select 'acc_' || g, 'g' || g, 'google', 'ens_' || g, 'tok-a-' || md5(g::text), 'tok-r-' || md5(g::text), 'tok-i-' || md5(g::text), now(), now()
  from generate_series(1, :n, 2) g;
insert into session (id, "expiresAt", token, "createdAt", "updatedAt", "ipAddress", "userAgent", "userId")
select 'ses_' || g, now() + case when g % 3 = 0 then interval '-5 days' else interval '20 days' end, md5('s' || g), now(), now(), '203.0.113.' || (g % 250), 'Navegador de ensayo', 'ens_' || g
  from generate_series(1, :n) g;
insert into verification (id, identifier, value, "expiresAt", "createdAt", "updatedAt")
select 'ver_' || g, 'persona' || g || '@ensayo.invalid', md5('v' || g), now() - interval '1 hour', now(), now() from generate_series(1, :n / 10) g;
insert into app.account_access (user_id, status, trial_ends_at, paid_until, updated_at, updated_by)
select 'ens_' || g, case when g % 7 = 0 then 'active' when g % 11 = 0 then 'suspended' else 'trial' end, now() + interval '5 days', case when g % 7 = 0 then now() + interval '20 days' end, now(), 'ensayo'
  from generate_series(1, :n) g;
insert into app.payment (user_id, external_reference, amount_clp, days, status, created_at, paid_at)
select 'ens_' || g, 'ensayo_' || g, 5000, 30, 'paid', now() - interval '3 days', now() - interval '3 days' from generate_series(7, :n, 7) g;
insert into app.user_state (user_id, data, updated_at)
select 'ens_' || g, jsonb_build_object(
  'body', jsonb_build_object('name', 'Persona ' || g, 'birthDate', '1990-01-01', 'sex', case when g % 2 = 0 then 'femenino' else 'masculino' end,
    'heightCm', 150 + g % 40, 'weightKg', 50 + g % 50, 'goal', 'Comer mejor', 'sports', '[]'::jsonb, 'restrictions', '[]'::jsonb, 'allergies', '', 'dislikes', '',
    'mealsPerDay', '4', 'health', '[]'::jsonb, 'competition', null, 'updatedAt', '2026-12-01T10:00:00.000Z'),
  'trainings', jsonb_build_array(jsonb_build_object('id', 't' || g, 'sport', 'Correr', 'durationMin', 45, 'date', '2026-12-10')),
  'hydration', jsonb_build_object('goalMl', 2000)), now()
  from generate_series(1, :n) g;
insert into app.memory_item (id, user_id, kind, text, created_at)
select 'mem_' || g || '_' || k, 'ens_' || g, 'evita', 'No le gusta el alimento ' || k, now() from generate_series(1, :n) g, generate_series(1, 3) k;
insert into app.conversation_turn (user_id, position, role, content, meta, created_at)
select 'ens_' || g, k, case when k % 2 = 0 then 'assistant' else 'user' end, 'Mensaje de ensayo ' || k, '{}'::jsonb, now() from generate_series(1, :n) g, generate_series(1, 20) k;
insert into app.ai_usage (user_id, user_hash, at, line)
select 'ens_' || g, md5('ens_' || g), now() - (k % 40) * interval '1 day',
  jsonb_build_object('at', to_char((now() - (k % 40) * interval '1 day') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'user', md5('ens_' || g), 'model', 'gemini-ensayo', 'calls', 1, 'promptTokens', 900, 'completionTokens', 120, 'costUsd', 0.0002)
  from generate_series(1, :n) g, generate_series(1, 10) k;
commit;
