-- Después de restaurar un respaldo (plan de respaldos §5): vuelve a eliminar las cuentas dadas de baja después de la
-- fecha del respaldo. Lee por la entrada estándar el registro de bajas MÁS RECIENTE (CSV id_hash,deleted_at, exportado
-- por scripts/backup-db.sh) y lo une al registro que trae la base restaurada. No imprime ids ni datos personales.
-- Uso: psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 -f db/ops/reaplicar-bajas.sql < bajas-AAAAMMDDTHHMMSSZ.csv
\set ON_ERROR_STOP 1
begin;
create temp table bajas_externas (id_hash text, deleted_at timestamptz) on commit drop;
\copy bajas_externas from pstdin with (format csv)
insert into app.deletion_ledger (id_hash, deleted_at)
  select id_hash, min(deleted_at) from bajas_externas where id_hash ~ '^[0-9a-f]{64}$' group by id_hash
  on conflict (id_hash) do nothing;
with d as (
  delete from "user" u using app.deletion_ledger l where l.id_hash = app.account_id_hash(u.id) returning 1
)
select count(*) as cuentas_eliminadas_de_nuevo from d;
commit;
