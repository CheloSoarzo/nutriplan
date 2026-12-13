#!/usr/bin/env bash
# Latencia percibida desde Chile (fase E). Se ejecuta DESDE UN EQUIPO EN CHILE (no desde el servidor): solo pide
# páginas públicas y /api/health, N veces cada una (20 por defecto), una a la vez. No es prueba de carga ni inicia sesión.
# Funciona en macOS y Linux. Uso: tests/latencia/latencia-chile.sh [https://eat4fun.cl]
set -euo pipefail
BASE="${1:-https://eat4fun.cl}"
N="${N:-20}"
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
pct() { sort -n | awk -v q="$1" '{v[NR]=$1} END {i=int(NR*q); if (i<1) i=1; printf "%.0f", v[i]}'; }
for path in / /api/health /privacidad; do
  : > "$tmp"
  for i in $(seq "$N"); do
    curl -s -o /dev/null -m 15 -w "%{time_connect} %{time_starttransfer} %{time_total} %{http_code}\n" "$BASE$path?l=$i" >> "$tmp" || true
    sleep 0.5
  done
  ttfb50=$(awk '{print $2*1000}' "$tmp" | pct 0.5); ttfb95=$(awk '{print $2*1000}' "$tmp" | pct 0.95)
  tot50=$(awk '{print $3*1000}' "$tmp" | pct 0.5); tot95=$(awk '{print $3*1000}' "$tmp" | pct 0.95)
  con50=$(awk '{print $1*1000}' "$tmp" | pct 0.5); err=$(awk '$4>=400 || $4==0' "$tmp" | wc -l | tr -d ' ')
  printf "%-12s n=%s  conexión p50=%s ms  primer byte p50=%s p95=%s ms  total p50=%s p95=%s ms  errores=%s\n" \
    "$path" "$N" "$con50" "$ttfb50" "$ttfb95" "$tot50" "$tot95" "$err"
done
echo "Borde de Cloudflare: $(curl -sI -m 10 "$BASE" | tr -d '\r' | awk -F'-' 'tolower($0) ~ /^cf-ray/ {print $NF}')"
