#!/usr/bin/env bash
# Vigilancia mínima sin servicios nuevos (MONITOREO_Y_ALERTAS.md). Cada 5 minutos. Avisa por correo (Brevo) SOLO al
# propietario y solo con conteos y estados: nunca datos de personas. Un aviso se repite como máximo cada 6 horas.
set -uo pipefail
BASE="${BASE:-http://127.0.0.1:3000}"; BACKUP_DIR="${BACKUP_DIR:-/var/backups/eat4fun}"; marca=/var/lib/eat4fun-vigilancia
mkdir -p "$marca"
avisar() { # $1 = clave, $2 = texto
  local f="$marca/$1"; [ -f "$f" ] && [ $(( $(date +%s) - $(stat -c %Y "$f") )) -lt 21600 ] && return 0
  touch "$f"; logger -t eat4fun-vigilancia "$1: $2"
  [ -n "${BREVO_API_KEY:-}" ] && [ -n "${ALERTA_PARA:-}" ] || return 0
  curl -s -m 15 -o /dev/null https://api.brevo.com/v3/smtp/email -H "api-key: $BREVO_API_KEY" -H 'content-type: application/json' \
    -d "{\"sender\":{\"email\":\"hola@eat4fun.cl\",\"name\":\"eat4fun alertas\"},\"to\":[{\"email\":\"$ALERTA_PARA\"}],\"subject\":\"[eat4fun] $1\",\"textContent\":\"$2\"}"
}
ok() { rm -f "$marca/$1"; }
# 1. App y base (dos fallas seguidas)
if curl -sf -m 10 "$BASE/api/health" | grep -q '"database":"ok"'; then ok app; rm -f "$marca/.app1"
elif [ -f "$marca/.app1" ]; then avisar app "La app o la base no responden en /api/health (2 intentos seguidos)."
else touch "$marca/.app1"; fi
# 2. Respaldo de hoy (después de las 05:00)
if [ "$(date +%H)" -ge 5 ]; then
  if find "$BACKUP_DIR" -name "eat4fun-$(date -u +%Y%m%d)*.dump.age" -size +1k | grep -q .; then ok respaldo
  else avisar respaldo "No hay respaldo cifrado de hoy en $BACKUP_DIR."; fi
fi
# 3. Disco
uso=$(df --output=pcent / | tail -1 | tr -dc 0-9); [ "$uso" -gt 80 ] && avisar disco "Disco al $uso %." || ok disco
# 4. Errores 5xx de la app en la última hora (solo conteo)
n=$(docker compose -f "${COMPOSE_FILE:?}" logs --since 1h "${APP_SERVICE:-app}" 2>/dev/null | grep -cE '\[(db|pagos|pdf|auth|ai)\].*(error|falló|Error)' || true)
[ "${n:-0}" -gt 20 ] && avisar errores "$n errores etiquetados en la última hora." || ok errores
exit 0
