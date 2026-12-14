-- Retención de datos técnicos (fase E1, SEG-16). Borra SOLO datos operativos vencidos; nunca perfiles, diario,
-- minutas, mediciones ni registros de pago (estos se conservan mientras exista la cuenta o por obligación tributaria).
-- Ejecutar a diario como dueño de la base (no como eat4fun_web):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/ops/retencion.sql
-- Plazos (decisión técnica preliminar, a confirmar por el propietario y la revisión legal):
--   sesiones vencidas hace > 1 día; enlaces mágicos/verificaciones vencidos; intentos de invitación > 1 día;
--   reservas de IA vencidas; invitaciones terminadas (vencidas, revocadas o aceptadas) hace > 30 días (guardan correo);
--   eventos de producto (seudónimos) > 400 días; líneas de uso de IA > 400 días; intentos de registro > 30 días;
--   huellas de pruebas gratis usadas > 24 meses.
begin;
create temp table retencion_resultado (tabla text, borradas bigint) on commit drop;
with d as (delete from public.session where "expiresAt" < now() - interval '1 day' returning 1)
  insert into retencion_resultado select 'session', count(*) from d;
with d as (delete from public.verification where "expiresAt" < now() returning 1)
  insert into retencion_resultado select 'verification', count(*) from d;
with d as (delete from app.invite_attempt where at < now() - interval '1 day' returning 1)
  insert into retencion_resultado select 'invite_attempt', count(*) from d;
with d as (delete from app.ai_reservation where expires_at < now() returning 1)
  insert into retencion_resultado select 'ai_reservation', count(*) from d;
with d as (
  delete from app.household_invite
   where coalesce(accepted_at, revoked_at, expires_at) < now() - interval '30 days'
     and (accepted_at is not null or revoked_at is not null or expires_at < now())
  returning 1)
  insert into retencion_resultado select 'household_invite', count(*) from d;
with d as (delete from app.product_event where at < now() - interval '400 days' returning 1)
  insert into retencion_resultado select 'product_event', count(*) from d;
with d as (delete from app.ai_usage where at < now() - interval '400 days' returning 1)
  insert into retencion_resultado select 'ai_usage', count(*) from d;
with d as (delete from app.admin_audit where at < now() - interval '24 months' returning 1)
  insert into retencion_resultado select 'admin_audit', count(*) from d;
with d as (delete from app.deletion_ledger where deleted_at < now() - interval '60 days' returning 1)
  insert into retencion_resultado select 'deletion_ledger', count(*) from d;
with d as (delete from app.signup_attempt where at < now() - interval '30 days' returning 1)
  insert into retencion_resultado select 'signup_attempt', count(*) from d;
with d as (delete from app.trial_ledger where first_at < now() - interval '24 months' returning 1)
  insert into retencion_resultado select 'trial_ledger', count(*) from d;
select tabla, borradas from retencion_resultado order by tabla;
commit;
