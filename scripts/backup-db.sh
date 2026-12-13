#!/usr/bin/env bash
# Respaldo cifrado de PostgreSQL (P0-8, SEG-06). Uso en el servidor (como deploy):
#   DATABASE_URL=postgres://… BACKUP_KEY_FILE=/ruta/clave BACKUP_DIR=/var/backups/eat4fun scripts/backup-db.sh
# Opcional, copia fuera del servidor (requiere contratar el almacenamiento y la aprobación de Chelo):
#   BACKUP_S3_URI=s3://bucket/eat4fun  (+ credenciales del proveedor en el entorno de aws-cli)
# No imprime datos ni secretos. Falla si algo falla (set -euo pipefail).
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
pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:$BACKUP_KEY_FILE" -out "$out"
sha256sum "$out" > "$out.sha256"
echo "respaldo: $(basename "$out") ($(du -h "$out" | cut -f1))"
if [ -n "${BACKUP_S3_URI:-}" ]; then
  aws s3 cp --only-show-errors "$out" "$BACKUP_S3_URI/"
  aws s3 cp --only-show-errors "$out.sha256" "$BACKUP_S3_URI/"
  echo "copia externa: $BACKUP_S3_URI/$(basename "$out")"
fi
find "$BACKUP_DIR" -name 'eat4fun-*.dump.enc*' -mtime +"$KEEP_DAYS" -delete
