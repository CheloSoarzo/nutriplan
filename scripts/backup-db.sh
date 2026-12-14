#!/usr/bin/env bash
# Respaldo cifrado de PostgreSQL (P0-8, SEG-06). Uso en el servidor (como deploy):
#   DATABASE_URL=postgres://… BACKUP_KEY_FILE=/ruta/clave BACKUP_DIR=/var/backups/eat4fun scripts/backup-db.sh
# Opcional, copia fuera del servidor (requiere contratar el almacenamiento y la aprobación de Chelo):
#   BACKUP_S3_URI=s3://bucket/eat4fun  (+ credenciales del proveedor en el entorno de aws-cli)
# No imprime datos ni secretos. Falla si algo falla (set -euo pipefail).
# Fase E2: el rol del respaldo debe poder leer todo sin RLS (FORCE RLS hace fallar pg_dump con el dueño de las tablas):
#   create role eat4fun_backup login bypassrls; grant pg_read_all_data to eat4fun_backup;  (solo lectura)
# PG_DUMP permite usar el pg_dump del contenedor, que coincide con la versión del servidor, p. ej.:
#   PG_DUMP="docker compose exec -T postgres pg_dump"  (entonces DATABASE_URL es la del interior del contenedor)
# Desde E2 el respaldo CONSERVA dueños y permisos (antes --no-owner --no-privileges): sin ellos, una base restaurada
# perdía los grants de eat4fun_web y la app no podía leer. Restaurar con un superusuario y los roles ya creados.
set -euo pipefail
: "${DATABASE_URL:?Falta DATABASE_URL}"
: "${BACKUP_AGE_RECIPIENT:=}"
# Cifrado recomendado (fase E): age con clave PÚBLICA (BACKUP_AGE_RECIPIENT=age1…). El servidor solo puede cifrar; la
# clave privada para descifrar queda fuera del servidor y del repositorio (equipo del propietario + copia offline).
# Alternativa anterior: BACKUP_KEY_FILE (clave simétrica; el servidor también podría descifrar).
if [ -z "$BACKUP_AGE_RECIPIENT" ]; then : "${BACKUP_KEY_FILE:?Falta BACKUP_AGE_RECIPIENT (recomendado) o BACKUP_KEY_FILE}"; fi
BACKUP_DIR="${BACKUP_DIR:-/var/backups/eat4fun}"
# Retención máxima 14 días (decisión del propietario, sujeta a revisión legal). -mtime +13 borra lo que tiene 14 días
# o más; como corre a diario, ninguna copia local supera ~14 días. En R2 manda la regla de ciclo de vida (ver
# procedimiento de puesta en marcha).
KEEP_DAYS="${KEEP_DAYS:-13}"
mkdir -p "$BACKUP_DIR"
umask 077
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
if [ -n "$BACKUP_AGE_RECIPIENT" ]; then out="$BACKUP_DIR/eat4fun-$stamp.dump.age"; else out="$BACKUP_DIR/eat4fun-$stamp.dump.enc"; fi
trap 'rm -f "$out"' ERR
if [ -n "$BACKUP_AGE_RECIPIENT" ]; then
  ${PG_DUMP:-pg_dump} --format=custom "$DATABASE_URL" | age -r "$BACKUP_AGE_RECIPIENT" -o "$out"
else
  ${PG_DUMP:-pg_dump} --format=custom "$DATABASE_URL" \
    | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$BACKUP_KEY_FILE" -out "$out"
fi
# Huella con el nombre del archivo (sin ruta): sirve igual tras copiarlo a otro lugar.
(cd "$BACKUP_DIR" && sha256sum "$(basename "$out")" > "$(basename "$out").sha256")
echo "respaldo: $(basename "$out") ($(du -h "$out" | cut -f1))"
# Registro de bajas (migración 025) aparte, sin cifrar (solo huellas SHA-256 de ids aleatorios y fechas): al restaurar
# un respaldo antiguo se aplica el MÁS RECIENTE con db/ops/reaplicar-bajas.sql para no reactivar cuentas eliminadas.
bajas="$BACKUP_DIR/bajas-$stamp.csv"
if [ "$(${PSQL:-psql} "$DATABASE_URL" -X -At -c "select to_regclass('app.deletion_ledger') is not null")" = "t" ]; then
  ${PSQL:-psql} "$DATABASE_URL" -X -At -c "\\copy (select id_hash, deleted_at from app.deletion_ledger order by deleted_at) to stdout with (format csv)" > "$bajas"
  echo "registro de bajas: $(basename "$bajas") ($(wc -l < "$bajas") bajas)"
fi
# Roles (sin contraseñas) y huellas del contenido, para restaurar con los dueños y roles reales y comprobar la copia
# en un entorno aislado (scripts/restore-aislado.sh). Las huellas solo coinciden exactamente si no hubo escrituras
# entre el volcado y las huellas (ventana de mantenimiento); fuera de ella sirven como referencia de conteos.
roles="$BACKUP_DIR/roles-$stamp.sql"
${PG_DUMPALL:-pg_dumpall} --roles-only --no-role-passwords -d "$DATABASE_URL" > "$roles"
if [ -n "$BACKUP_AGE_RECIPIENT" ]; then
  huellas="$BACKUP_DIR/huellas-$stamp.txt.age"
  ${PSQL:-psql} "$DATABASE_URL" -X -q -At -v ON_ERROR_STOP=1 < "$(dirname "$0")/../db/ops/huellas.sql" | age -r "$BACKUP_AGE_RECIPIENT" -o "$huellas"
fi
if [ -n "${BACKUP_S3_URI:-}" ]; then
  # R2 u otro S3 compatible: BACKUP_S3_ENDPOINT=https://<cuenta>.eu.r2.cloudflarestorage.com (jurisdicción UE)
  # AWS permite usar aws-cli en Docker sin instalarlo en el servidor (ver deploy/ops/respaldo.env.ejemplo).
  # Con bloqueo de retención en el bucket (R2 bucket locks) ni esta credencial puede borrar ni sobrescribir copias.
  s3() { ${AWS:-aws} ${BACKUP_S3_ENDPOINT:+--endpoint-url "$BACKUP_S3_ENDPOINT"} s3 cp --only-show-errors "$@"; }
  s3 "$out" "$BACKUP_S3_URI/"
  s3 "$out.sha256" "$BACKUP_S3_URI/"
  if [ -f "$bajas" ]; then s3 "$bajas" "$BACKUP_S3_URI/bajas/"; fi
  s3 "$roles" "$BACKUP_S3_URI/"
  if [ -n "${huellas:-}" ]; then s3 "$huellas" "$BACKUP_S3_URI/"; fi
  echo "copia externa: $BACKUP_S3_URI/$(basename "$out")"
fi
find "$BACKUP_DIR" \( -name 'eat4fun-*.dump.enc*' -o -name 'eat4fun-*.dump.age*' -o -name 'bajas-*.csv' -o -name 'roles-*.sql' -o -name 'huellas-*.txt.age' \) -mtime +"$KEEP_DAYS" -delete
