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
: "${BACKUP_KEY_FILE:?Falta BACKUP_KEY_FILE (archivo con la clave de cifrado, fuera del servidor también)}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/eat4fun}"
KEEP_DAYS="${KEEP_DAYS:-14}"
mkdir -p "$BACKUP_DIR"
umask 077
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
out="$BACKUP_DIR/eat4fun-$stamp.dump.enc"
trap 'rm -f "$out"' ERR
${PG_DUMP:-pg_dump} --format=custom "$DATABASE_URL" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$BACKUP_KEY_FILE" -out "$out"
# Huella con el nombre del archivo (sin ruta): sirve igual tras copiarlo a otro lugar.
(cd "$BACKUP_DIR" && sha256sum "$(basename "$out")" > "$(basename "$out").sha256")
echo "respaldo: $(basename "$out") ($(du -h "$out" | cut -f1))"
if [ -n "${BACKUP_S3_URI:-}" ]; then
  aws s3 cp --only-show-errors "$out" "$BACKUP_S3_URI/"
  aws s3 cp --only-show-errors "$out.sha256" "$BACKUP_S3_URI/"
  echo "copia externa: $BACKUP_S3_URI/$(basename "$out")"
fi
find "$BACKUP_DIR" -name 'eat4fun-*.dump.enc*' -mtime +"$KEEP_DAYS" -delete
