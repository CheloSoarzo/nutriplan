#!/usr/bin/env bash
# Restauración de un respaldo REAL en un entorno aislado y protegido (puesta en marcha, punto 6).
# Corre en el equipo del propietario (Mac con Docker Desktop), que es el único lugar donde está la clave privada de age.
#   - El contenedor no tiene red (--network none): ni la base restaurada ni sus datos pueden salir a internet.
#   - Los datos viven en memoria (tmpfs): al terminar se borra el contenedor y no queda copia en disco.
#   - Restaura con los roles reales de producción (roles-*.sql, sin contraseñas) y conserva dueños y permisos.
#   - Compara las huellas (conteo + MD5 por tabla) con las del origen y lista la estructura de seguridad.
#   - Si se entrega el registro de bajas más reciente, vuelve a eliminar las cuentas dadas de baja después del respaldo.
# No imprime datos personales: solo nombres de tabla, conteos, huellas y resultados.
# Uso:
#   BACKUP_AGE_IDENTITY=~/.eat4fun/respaldos/clave-privada.txt \
#   scripts/restore-aislado.sh eat4fun-AAAAMMDDTHHMMSSZ.dump.age roles-AAAAMMDDTHHMMSSZ.sql \
#       [huellas-AAAAMMDDTHHMMSSZ.txt.age] [bajas-MAS-RECIENTE.csv]
# KEEP=1 deja el contenedor (sin red) para revisarlo con: docker exec -it eat4fun-restauracion psql -U postgres eat4fun
set -euo pipefail
dump="${1:?Falta el respaldo .dump.age}"; roles="${2:?Falta roles-*.sql}"; huellas="${3:-}"; bajas="${4:-}"
: "${BACKUP_AGE_IDENTITY:?Falta BACKUP_AGE_IDENTITY (archivo de la clave privada de age)}"
PG_IMAGE="${PG_IMAGE:-postgres:17}"
c=eat4fun-restauracion
here="$(cd "$(dirname "$0")/.." && pwd)"
(cd "$(dirname "$dump")" && shasum -a 256 -c "$(basename "$dump").sha256" >/dev/null 2>&1 || sha256sum -c "$(basename "$dump").sha256" >/dev/null)
echo "1/6 integridad del archivo: OK (sha256)"
docker rm -f "$c" >/dev/null 2>&1 || true
docker run -d --name "$c" --network none --tmpfs /var/lib/postgresql/data:rw,size=2g \
  -e POSTGRES_PASSWORD="$(openssl rand -hex 16)" "$PG_IMAGE" >/dev/null
[ "${KEEP:-}" = "1" ] || trap 'docker rm -f "$c" >/dev/null 2>&1 || true; echo "contenedor borrado (no queda copia)"' EXIT
for _ in $(seq 1 30); do docker exec "$c" pg_isready -U postgres -q 2>/dev/null && break; sleep 1; done
sleep 2
P() { docker exec -i "$c" psql -U postgres -X -q -At "$@"; }
echo "2/6 contenedor aislado: $(docker inspect -f '{{.HostConfig.NetworkMode}}' "$c") (sin red), datos en memoria"
# Roles reales (sin contraseñas). «postgres» ya existe en la imagen: ese único error es esperado.
P -v ON_ERROR_STOP=0 < "$roles" 2>&1 | grep -v 'role "postgres" already exists' | grep -E 'ERROR' && { echo "error al crear roles"; exit 1; } || true
echo "3/6 roles creados: $(P -c "select string_agg(rolname, ', ' order by rolname) from pg_roles where rolname !~ '^pg_' and rolname <> 'postgres'")"
P -c "create database eat4fun"
age -d -i "$BACKUP_AGE_IDENTITY" "$dump" | docker exec -i "$c" pg_restore -U postgres --exit-on-error -d eat4fun
echo "4/6 restauración: OK ($(P -d eat4fun -c "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname in ('public','app')") tablas)"
if [ -n "$huellas" ]; then
  if diff <(age -d -i "$BACKUP_AGE_IDENTITY" "$huellas") <(P -d eat4fun -v ON_ERROR_STOP=1 < "$here/db/ops/huellas.sql") >/dev/null; then
    echo "5/6 huellas: IDÉNTICAS al origen en todas las tablas"
  else
    echo "5/6 huellas: DIFIEREN en estas tablas (normal solo si hubo escrituras entre el volcado y las huellas):"
    diff <(age -d -i "$BACKUP_AGE_IDENTITY" "$huellas" | cut -d'|' -f1,2) <(P -d eat4fun < "$here/db/ops/huellas.sql" | cut -d'|' -f1,2) | grep '^[<>]' || echo "   (mismos conteos; cambió el contenido)"
  fi
else
  echo "5/6 huellas: no entregadas (se omite la comparación)"
fi
# Estructura de seguridad: dueños, FORCE RLS, políticas, permisos de la app y aislamiento por persona.
P -d eat4fun <<'SQL'
select 'dueños de tablas: ' || string_agg(distinct pg_get_userbyid(c.relowner), ', ')
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname in ('public','app');
select 'tablas con FORCE RLS: ' || count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and n.nspname = 'app' and c.relforcerowsecurity;
select 'políticas: ' || count(*) from pg_policies where schemaname in ('public','app');
select 'permisos de eat4fun_web: ' || count(*) from information_schema.role_table_grants where grantee = 'eat4fun_web';
select 'eat4fun_backup: bypassrls=' || rolbypassrls || ', lectura total=' || pg_has_role('eat4fun_backup', 'pg_read_all_data', 'member')
  from pg_roles where rolname = 'eat4fun_backup';
SQL
# La app conecta como eat4fun_web y hace SET ROLE eat4fun_app (en producción eat4fun_web no hereda sus permisos).
echo "   aislamiento: la app sin persona ve $(P -d eat4fun -c "set role eat4fun_web; set role eat4fun_app; select count(*) from app.user_state") filas de user_state (debe ser 0)"
if [ -n "$bajas" ]; then
  docker cp "$here/db/ops/reaplicar-bajas.sql" "$c:/tmp/reaplicar-bajas.sql"
  echo "6/6 registro de bajas: $(docker exec -i "$c" psql -U postgres -X -q -At -d eat4fun -f /tmp/reaplicar-bajas.sql < "$bajas") cuentas eliminadas de nuevo"
else
  echo "6/6 registro de bajas: no entregado (se omite)"
fi
echo "restauración aislada: TERMINADA"
