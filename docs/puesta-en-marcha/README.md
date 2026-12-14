# Puesta en marcha de 1.0.0-rc.1 (13/12/2026)

Material genérico, sin datos del servidor de producción (el procedimiento con comandos para el servidor real está fuera
del repositorio). Nada de esto se ha ejecutado en producción.

| Archivo | Qué es | Verificado |
|---|---|---|
| `COMPATIBILIDAD_NAVEGADORES.md` | Fallas de Firefox (7) y WebKit (6): 3 errores reales corregidos, resto de las pruebas | Chromium, Firefox y WebKit 117/117 |
| `deploy/caddy/cobros-apagados.caddy` | Corta la creación de pagos en el proxy; el aviso de Mercado Pago sigue llegando | Caddy 2.11 local |
| `deploy/caddy/mantenimiento.caddy` | 503 para el público (lecturas y escrituras); solo pasa la IP del propietario | Caddy 2.11 local |
| `db/ops/rol-respaldo.sql` | Rol de respaldo de solo lectura (BYPASSRLS, sin contraseña, sin objetos grandes ni temporales) + `pg_hba` que rechaza TCP | Copia aislada con roles de producción |
| `scripts/backup-db.sh` | Ahora también guarda roles (sin contraseñas) y huellas cifradas; retención local máxima 14 días | Copia aislada |
| `scripts/restore-aislado.sh` | Restaura un respaldo en un contenedor sin red y en memoria, con roles reales; compara huellas; reaplica bajas | Copia sintética: huellas idénticas, 3 bajas reaplicadas |
| `deploy/ops/bajas-sync.sh` | Copia externa del registro de bajas cada 10 minutos si cambió | Copia aislada |
| `deploy/ops/vigilancia.sh` + `deploy/systemd/` | Salud, respaldo del día, disco y errores → correo solo al propietario; timers de respaldo, bajas y retención | Sintaxis |
| `tests/gemini-real/` | Prueba controlada de Gemini (60 casos sintéticos, tope duro ≤ USD 2, simultáneas y reinicios) | Ensayo con proveedor simulado (USD 0) |
| `src/ai/guard.ts` | Detección de riesgo ampliada: 6 preguntas de riesgo que el asistente no derivaba | `guard-riesgo.test.ts` |

Ensayos clave:
- `default_transaction_read_only` **no basta** como candado: `BEGIN READ WRITE` lo salta. El bloqueo de escrituras usa
  tres candados independientes (proxy, app detenida, rol de la app sin login).
- La app 0.6.0 corre sobre el esquema 025 (ensayo de la fase E), así que volver atrás no exige deshacer migraciones.
