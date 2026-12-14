# eat4fun — Plan de migración a Santiago (fase E2) — ALTERNATIVA FUTURA

> **Cancelado como requisito de lanzamiento (decisión del propietario, 13/12/2026, 13:36 hora de Chile).** eat4fun se
> queda en Vultr São Paulo, en el servidor actual. Este documento queda solo como alternativa futura. Si algún día se
> retoma: la vuelta atrás debe seguir el mismo método de `PLAN_DESPLIEGUE_Y_RECUPERACION.md` §5 (copia completa en
> sentido inverso con mantenimiento y huellas, sin reaplicar escrituras a mano), y el RPO se distingue entre la ventana
> (0, sin escrituras) y después de habilitarlas (el de la estrategia de respaldos). La «vuelta atrás» descrita abajo
> (reaplicar a mano) está **reemplazada**.

Fecha: 13/12/2026. **No se contrató ni migró nada.** Precios de Vultr leídos el 11/12/2026 (API de planes); confirmarlos
en la consola el día de contratar. Todos los montos en USD sin IVA (la cuenta cobra IVA 19 % adicional).

## 1. Por qué

Los datos de salud están hoy en São Paulo (servidor contratado el 10/12 con la decisión de mudarse antes de datos reales).
La Ley 21.719 permite transferencias internacionales con garantías, pero tener los datos en Chile simplifica el
cumplimiento, reduce la latencia y es lo que el propietario decidió.

## 2. Proveedores con región en Santiago

| Proveedor | Región | Comentario |
|---|---|---|
| **Vultr** (recomendado) | `scl` | Mismo proveedor y la misma forma de operar (Docker, Ubuntu 24.04); el propietario ya tiene cuenta y servidores ahí (sin mezclar con los clínicos) |
| Google Cloud | `southamerica-west1` | Más caro y más complejo para un solo servidor |
| Oracle Cloud | `sa-santiago-1` (y Valparaíso) | Nivel gratuito generoso pero con capacidad variable; más complejo |
| Microsoft Azure | Chile Central | Más caro para este tamaño |
| Latitude.sh, Zenlayer | Santiago | Bare metal; sobredimensionado hoy |

## 3. Dimensionamiento por personas activas

Supuestos: 1 de cada 5 registradas está activa; concurrentes ≈ 5 % de las activas en hora punta; PDF y minutas son lo
más pesado (PDF familiar mensual 0,4–0,6 s en el contenedor de pruebas, no es una medición de producción); IA fuera del
servidor (Gemini).

| Activos | Concurrentes punta | Servidor | Base (1 año) | Plan Vultr sugerido | USD/mes |
|---|---|---|---|---|---|
| 100 | ~5 | 1 servidor (app + PostgreSQL) | < 1 GB | High Performance 2 vCPU / 4 GB (vhp-2c-4gb-amd) + respaldos Vultr 20 % | 24 + 4,80 = **28,80** |
| 500 | ~25 | 1 servidor | ~1 GB | Igual | **28,80** |
| 1.000 | ~50 | 1 servidor | ~2 GB | vhp-4c-8gb | 48 + 9,60 = **57,60** |
| 5.000 | ~250 | App y base separadas | ~8 GB | App vhp-4c-8gb (48) + base vhp-4c-8gb (48) + respaldos (19,20) | **115,20** |

Si los planes compartidos de 2 vCPU siguen agotados en `scl` (pasó el 11/12), la alternativa disponible fue Dedicated
CPU 1c/4 GB (USD 30 + 6 respaldos). Costos adicionales en todos los casos: R2 para respaldos (USD 0 en el volumen
esperado), Cloudflare plan gratuito, Brevo y Gemini según uso (fuera de este cálculo).

## 4. Procedimiento (cuando se apruebe)

1. **Preparar** (sin tocar producción): crear el servidor en `scl`, endurecerlo igual que el actual (llave SSH, UFW con
   solo IPs de Cloudflare en 80/443, fail2ban, actualizaciones automáticas, TZ America/Santiago), Docker, PostgreSQL 17
   con roles (`eat4fun`, `eat4fun_app`, `eat4fun_web`, `eat4fun_backup`).
2. **Ensayar**: restaurar el último respaldo verificado de São Paulo en el servidor nuevo, `restore-check.sh`, levantar
   la app en un subdominio con Cloudflare Access y probar login, minuta, diario, PDF.
3. **Ventana** (anunciada, 30 minutos, de noche): modo mantenimiento en São Paulo → respaldo final → copiar cifrado
   (scp entre servidores) → restaurar en Santiago → `restore-check.sh` (filas y estructura iguales) → pruebas de humo.
4. **DNS**: cambiar el registro A de Cloudflare a la IP nueva (con proxy de Cloudflare el cambio es casi inmediato;
   TTL automático). Mantener São Paulo encendido y en solo lectura 7 días.
5. **Validar integridad**: conteos por tabla, últimas 24 h de diario, pagos, consentimientos; webhooks de Mercado Pago y
   redirect de Google siguen en `https://eat4fun.cl` (no cambian).
6. **Cerrar**: tras 7 días sin problemas, respaldo final de São Paulo a R2, destruir el servidor y sus snapshots, y
   registrar la eliminación (los datos no deben quedar en Brasil).

**Vuelta atrás:** volver el DNS a São Paulo (minutos). Las escrituras hechas en Santiago después del corte se exportan y
se reaplican a mano (por eso el corte es corto y de noche). **RTO** objetivo: 1 hora; **RPO**: 0 (modo mantenimiento
durante la copia).

## 5. Decisiones pendientes del propietario

1. Aprobar el plan y el costo (USD 28,80 + IVA para empezar).
2. Fecha de la ventana (después de la auditoría de solo lectura del servidor actual).
3. Si staging va en un servidor aparte (~USD 10–12) o en el mismo.
