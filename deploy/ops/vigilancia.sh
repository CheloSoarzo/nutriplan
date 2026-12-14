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
# Prueba del canal de correo: ALERTA_PRUEBA=1 vigilancia.sh
if [ "${ALERTA_PRUEBA:-}" = "1" ]; then rm -f "$marca/prueba"; avisar prueba "Correo de prueba de la vigilancia de eat4fun (sin datos)."; exit 0; fi
# 1. App y base (dos fallas seguidas). 1.0.0-rc.1: /api/health con la base. 0.6.0 no tiene /api/health:
#    HEALTH_SIMPLE=1 revisa solo que la portada responda 200.
salud() {
  if [ "${HEALTH_SIMPLE:-}" = "1" ]; then [ "$(curl -s -o /dev/null -m 10 -w '%{http_code}' "$BASE/")" = "200" ]
  else curl -sf -m 10 "$BASE/api/health" | grep -q '"database":"ok"'; fi
}
if salud; then ok app; rm -f "$marca/.app1"
elif [ -f "$marca/.app1" ]; then avisar app "La app o la base no responden en /api/health (2 intentos seguidos)."
else touch "$marca/.app1"; fi
# 2. Respaldo cifrado de las últimas 26 horas (corre a las 03:30; margen para un atraso)
if find "$BACKUP_DIR" -name 'eat4fun-*.dump.age' -size +1k -mmin -1560 | grep -q .; then ok respaldo
else avisar respaldo "No hay respaldo cifrado de las últimas 26 horas en $BACKUP_DIR."; fi
# 2b. Última corrida del respaldo con error
systemctl is-failed --quiet eat4fun-respaldo.service && avisar respaldo-fallo "La última corrida de eat4fun-respaldo.service falló (journalctl -u eat4fun-respaldo)." || ok respaldo-fallo
# 3. Disco
uso=$(df --output=pcent / | tail -1 | tr -dc 0-9); [ "$uso" -gt 80 ] && avisar disco "Disco al $uso %." || ok disco
# 4. Errores 5xx de la app en la última hora (solo conteo)
n=$(docker compose -f "${COMPOSE_FILE:?}" logs --since 1h "${APP_SERVICE:-app}" 2>/dev/null | grep -cE '\[(db|pagos|pdf|auth|ai)\].*(error|falló|Error)' || true)
[ "${n:-0}" -gt 20 ] && avisar errores "$n errores etiquetados en la última hora." || ok errores
# 5. Presupuesto global de IA (decisión 13/12/2026): un aviso por umbral (50, 75 y 90 %) y por mes. Solo informa: el
#    tope nunca sube solo; al 100 % la app ya responde sin IA. Necesita E4F_OPS_TOKEN (el mismo de app.env).
avisar_una_vez() { local f="$marca/$1"; [ -f "$f" ] && return 0; avisar "$1" "$2"; }
if [ -n "${E4F_OPS_TOKEN:-}" ]; then
  nivel=$(curl -s -m 10 -H "x-e4f-ops: $E4F_OPS_TOKEN" "$BASE/api/ops/presupuesto-ia" | grep -oE '"nivel":[0-9]+' | tr -dc 0-9)
  mes=$(date +%Y-%m)
  for umbral in 50 75 90 100; do
    [ "${nivel:-0}" -ge "$umbral" ] && avisar_una_vez "ia-$umbral-$mes" "El gasto de IA de $mes llegó al $umbral % del presupuesto global (USD ${AI_BUDGET_USD_MONTH:-50}). El tope no se sube solo$( [ "$umbral" = 100 ] && echo '; la IA ya responde con el motor, sin IA' )."
  done
  # 6. Conciliación de pagos con Mercado Pago (pendientes y reembolsos), una vez por hora. No depende del webhook.
  hora=$(date +%Y%m%d%H)
  if [ ! -f "$marca/conciliar-$hora" ]; then
    : > "$marca/conciliar-$hora"
    find "$marca" -name 'conciliar-*' -mmin +180 -delete 2>/dev/null || true
    r=$(curl -s -m 60 -X POST -H "x-e4f-ops: $E4F_OPS_TOKEN" "$BASE/api/ops/conciliar-pagos")
    reemb=$(echo "$r" | grep -oE '"reembolsadas":[0-9]+' | tr -dc 0-9)
    [ "${reemb:-0}" -gt 0 ] && avisar "reembolso-$hora" "Conciliación de pagos: $reemb pago(s) reembolsado(s) en Mercado Pago; se descontaron sus días. Revisa el panel."
  fi
fi
exit 0
