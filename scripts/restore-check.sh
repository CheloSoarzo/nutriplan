#!/usr/bin/env bash
# Prueba de restauración (P0-8): descifra un respaldo, lo restaura en una base NUEVA y compara filas por tabla
# con la base de origen. Nunca escribe en la base de origen. Uso:
#   SOURCE_URL=postgres://…/eat4fun ADMIN_URL=postgres://…/postgres BACKUP_KEY_FILE=… scripts/restore-check.sh archivo.dump.enc
set -euo pipefail
file="${1:?Falta el archivo de respaldo}"
: "${SOURCE_URL:?Falta SOURCE_URL}" "${ADMIN_URL:?Falta ADMIN_URL (para crear la base temporal)}" "${BACKUP_KEY_FILE:?Falta BACKUP_KEY_FILE}"
sha256sum -c "$file.sha256" >/dev/null
tmp="restore_check_$(date +%s)"
psql "$ADMIN_URL" -qc "create database $tmp" >/dev/null
target="${ADMIN_URL%/*}/$tmp"
trap 'psql "$ADMIN_URL" -qc "drop database if exists $tmp" >/dev/null' EXIT
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:$BACKUP_KEY_FILE" -in "$file" \
  | pg_restore --no-owner --no-privileges --exit-on-error -d "$target"
q="select n.nspname||'.'||c.relname, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::int
   from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname in ('public','app') order by 1"
# Las tablas con FORCE RLS se cuentan como dueño de la base (o superusuario) para ver todas las filas.
diff <(psql "$SOURCE_URL" -Atc "$q") <(psql "$target" -Atc "$q") && echo "restauración OK: mismas filas en todas las tablas"
