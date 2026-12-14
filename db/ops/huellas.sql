-- Huellas de conciliación (fase E, plan de migración §5): por cada tabla de public y app, cantidad de filas y una huella
-- MD5 del contenido ordenado. Se ejecuta en origen y destino; si todas las líneas coinciden, la copia es idéntica.
-- No imprime datos: solo nombre de tabla, conteo y huella. Ejecutar con el rol de respaldo (BYPASSRLS), en solo lectura:
--   psql "$URL_RESPALDO" -X -q -At -v ON_ERROR_STOP=1 -f db/ops/huellas.sql > huellas-origen.txt
\set ON_ERROR_STOP 1
begin transaction isolation level repeatable read read only;
set local statement_timeout = '120s';
select format(
  'select %L || '' | '' || count(*) || '' | '' || coalesce(md5(string_agg(md5(t::text), '''' order by md5(t::text))), ''vacía'') from %I.%I t',
  n.nspname || '.' || c.relname, n.nspname, c.relname)
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind = 'r' and n.nspname in ('public', 'app')
order by n.nspname, c.relname
\gexec
rollback;
