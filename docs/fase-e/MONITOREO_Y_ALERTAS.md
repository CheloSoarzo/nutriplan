# eat4fun — Monitoreo y alertas (fase E3)

Fecha: 13/12/2026. Diseño para el servidor actual (São Paulo), **sin contratar servicios**. Nada está instalado en el
servidor: hacerlo requiere autorización.

## 1. Señales que ya existen en el código

| Señal | Dónde | Datos personales |
|---|---|---|
| `GET /api/health` → `{ ok, version, staging, database }`, 503 si la base no responde | `src/app/api/health/route.ts` | Ninguno |
| Registros con etiqueta: `[pagos]`, `[pdf]`, `[auth]`, `[db]`, `[ai]` | `console.error` en el servidor | Sin datos de salud ni tokens (revisado en E1) |
| PDF ocupado (503 con reintento) | cola de PDF | Ninguno |
| Acciones de administración | `app.admin_audit` (024) | Solo el id de la cuenta |
| Respaldo y registro de bajas | salida de `backup-db.sh` | Ninguno |
| Gasto de IA y avisos por umbral | panel de IA | Agregado |

## 2. Alertas propuestas

| Alerta | Regla | Cómo (sin costo) |
|---|---|---|
| App caída | `/api/health` falla 2 veces seguidas (cada 5 min) | Cron en el servidor + **Cloudflare Health Checks** o notificaciones del plan gratuito (a confirmar en la cuenta) |
| Base caída | `database ≠ ok` | Igual |
| Respaldo del día ausente o restauración semanal fallida | No hay línea «respaldo:» de hoy | Cron 05:00 que revisa el estado y envía un correo con Brevo |
| Disco | > 80 % | Cron diario `df` |
| Errores 5xx | > 20 en 1 h | Conteo por etiqueta en `docker logs`, sin el texto del mensaje |
| Pagos | Avisos rechazados o pagos `created` de más de 48 h | Consulta diaria de conteos |
| IA | 80 % del tope mensual | Correo (el panel ya avisa) |
| SSH | Intentos fallidos fuera de lo normal | fail2ban ya bloquea; resumen semanal |

Los correos van solo al propietario, desde la cuenta de Brevo que ya existe. Ninguna alerta incluye datos de salud,
correos de personas ni contenido nutricional.

## 3. Indicadores de la beta

Conteos diarios, sin identificar a nadie: cuentas activas en 7 días, comidas registradas, minutas generadas, PDF, errores
por etiqueta, tiempo p95 de Hoy y del diario (a partir de los registros de acceso de Caddy), gasto de IA.
