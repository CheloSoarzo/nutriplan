#!/usr/bin/env bash
# Copia externa del registro de bajas (puesta en marcha, punto 4). Cada 10 minutos: si cambió, sube el registro
# completo a R2 (bajas/actual.csv y una copia con fecha). Así, si el servidor se pierde, una restauración no
# reactiva cuentas eliminadas DESPUÉS del último respaldo diario. Solo huellas SHA-256 y fechas: sin datos personales.
set -euo pipefail
: "${DATABASE_URL:?}" "${BACKUP_DIR:?}"
umask 077
estado="$BACKUP_DIR/.bajas-sync.sha256"
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
${PSQL:-psql} "$DATABASE_URL" -X -At -c "\\copy (select id_hash, deleted_at from app.deletion_ledger order by deleted_at, id_hash) to stdout with (format csv)" > "$tmp"
h="$(sha256sum "$tmp" | cut -d' ' -f1)"
[ -f "$estado" ] && [ "$(cat "$estado")" = "$h" ] && exit 0
dest="$BACKUP_DIR/bajas-actual.csv"; cp "$tmp" "$dest"
if [ -n "${BACKUP_S3_URI:-}" ]; then
  s3() { ${AWS:-aws} ${BACKUP_S3_ENDPOINT:+--endpoint-url "$BACKUP_S3_ENDPOINT"} s3 cp --only-show-errors "$@"; }
  s3 "$dest" "$BACKUP_S3_URI/bajas/actual.csv"
  s3 "$dest" "$BACKUP_S3_URI/bajas/bajas-$(date -u +%Y%m%dT%H%M%SZ).csv"
fi
echo "$h" > "$estado"
echo "registro de bajas actualizado ($(wc -l < "$dest") bajas)"
