#!/usr/bin/env bash
# Prueba de restauración (P0-8): descifra un respaldo, lo restaura en una base NUEVA y compara filas por tabla
# con la base de origen. Nunca escribe en la base de origen. Uso:
#   SOURCE_URL=postgres://…/eat4fun ADMIN_URL=postgres://…/postgres BACKUP_KEY_FILE=… scripts/restore-check.sh archivo.dump.enc
# Fase E2: PSQL y PG_RESTORE permiten usar los del contenedor (misma versión que el servidor), p. ej.
#   PSQL="docker exec -i pg17 psql" PG_RESTORE="docker exec -i pg17 pg_restore"  (URLs del interior del contenedor)
# KEEP_DB=1 deja la base restaurada para pruebas funcionales (luego se borra a mano).
set -euo pipefail
PSQL="${PSQL:-psql}"
PG_RESTORE="${PG_RESTORE:-pg_restore}"
file="${1:?Falta el archivo de respaldo}"
: "${SOURCE_URL:?Falta SOURCE_URL}" "${ADMIN_URL:?Falta ADMIN_URL (para crear la base temporal)}"
# .dump.age: BACKUP_AGE_IDENTITY = archivo con la clave PRIVADA de age (solo en el equipo que restaura, nunca en el servidor).
# .dump.enc: BACKUP_KEY_FILE = clave simétrica (formato anterior).
case "$file" in
  *.age) : "${BACKUP_AGE_IDENTITY:?Falta BACKUP_AGE_IDENTITY para un respaldo .age}"; decrypt() { age -d -i "$BACKUP_AGE_IDENTITY" "$file"; } ;;
  *) : "${BACKUP_KEY_FILE:?Falta BACKUP_KEY_FILE}"; decrypt() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$BACKUP_KEY_FILE" -in "$file"; } ;;
esac
(cd "$(dirname "$file")" && sha256sum -c "$(basename "$file").sha256" >/dev/null)
tmp="restore_check_$(date +%s)"
$PSQL "$ADMIN_URL" -qc "create database $tmp" >/dev/null
target="${ADMIN_URL%/*}/$tmp"
[ "${KEEP_DB:-}" = "1" ] && echo "base restaurada: $tmp" || trap '$PSQL "$ADMIN_URL" -qc "drop database if exists $tmp" >/dev/null' EXIT
decrypt | $PG_RESTORE --exit-on-error -d "$target"
q="select n.nspname||'.'||c.relname, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::int
   from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname in ('public','app') order by 1"
# Estructura de seguridad: políticas, tablas con FORCE RLS, permisos por rol, funciones y dueños.
s="select 'politica '||schemaname||'.'||tablename||' '||policyname||' '||array_to_string(roles, ',') from pg_policies where schemaname in ('public','app')
   union all select 'force_rls '||n.nspname||'.'||c.relname||' '||c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname in ('public','app')
   union all select 'permiso '||table_schema||'.'||table_name||' '||grantee||' '||privilege_type from information_schema.role_table_grants where table_schema in ('public','app') and grantee <> 'postgres'
   union all select 'funcion '||p.proname||' secdef='||p.prosecdef||' '||coalesce(array_to_string(p.proconfig, ','), '') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app'
   union all select 'dueno '||n.nspname||'.'||c.relname||' '||pg_get_userbyid(c.relowner) from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname in ('public','app')
   order by 1"
# Las tablas con FORCE RLS se cuentan como superusuario (o un rol con BYPASSRLS) para ver todas las filas.
diff <($PSQL "$SOURCE_URL" -Atc "$q") <($PSQL "$target" -Atc "$q") && echo "restauración OK: mismas filas en todas las tablas"
diff <($PSQL "$SOURCE_URL" -Atc "$s") <($PSQL "$target" -Atc "$s") && echo "restauración OK: mismas políticas, FORCE RLS, permisos, funciones y dueños ($($PSQL "$target" -Atc "select count(*) from ($s) x") objetos)"
