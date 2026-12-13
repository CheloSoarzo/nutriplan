# eat4fun — Plan de staging, CI/CD y monitoreo (fase E2)

Fecha: 13/12/2026. **No se creó infraestructura con costo.** Lo hecho sin costo: CI en GitHub Actions (repositorio
público), `/api/health`, modo staging sin indexar. Lo demás espera aprobación.

## 1. Hecho en E2 (sin costo)

| Pieza | Detalle | Evidencia |
|---|---|---|
| CI | `.github/workflows/ci.yml`: PostgreSQL 17 (como producción), dueño **sin** superusuario, app conectada con `eat4fun_web`, migraciones desde cero, tipos, 444 pruebas, `npm audit`, build y E2E en Chromium. Sin secretos, sin despliegue, IA simulada, correo local | Corridas en el PR 9 |
| Estado | `GET /api/health` → `{ ok, version, staging, database }`, sin sesión ni datos de personas, `no-store`; 503 si la base no responde | E2E «GET /api/health…» |
| Staging sin indexar | `E4F_STAGING=1`: `robots.txt` bloquea todo y cabecera `X-Robots-Tag: noindex, nofollow` | `src/app/robots.ts`, `next.config.ts` |
| Datos sintéticos | `db/ops/ensayo/semilla-0.6.0.sql` (5.000 cuentas, correos `@ensayo.invalid`) | ensayo de migraciones |
| Restauración verificable | `scripts/restore-check.sh` compara filas y estructura de seguridad | plan de respaldos |

## 2. Diseño de staging (requiere aprobar costo)

| Requisito | Propuesta |
|---|---|
| Servidor | **Mismo servidor de producción, contenedores aparte** (costo USD 0) o un servidor chico aparte en Vultr Santiago (vc2-1c-2gb, ~USD 10–12/mes, confirmar). Recomiendo servidor aparte cuando haya datos reales de salud: un error en staging no debe poder tocar producción |
| Base | Base y volumen propios (`eat4fun_staging`), roles con contraseñas distintas; nunca una copia de producción con datos reales (solo sintéticos o anonimizados) |
| Dominio | `staging.eat4fun.cl` en Cloudflare (gratis), con **Cloudflare Access** (gratis hasta 50 personas) para que solo entren el propietario y quien pruebe |
| Indexación | `E4F_STAGING=1` (ya implementado) |
| Pagos | Mercado Pago credenciales de **prueba** y `MP_SANDBOX=1`; `salesEnabled` sigue `false` |
| IA | `AI_PROVIDER=mock` por defecto; Gemini solo con una clave aparte y tope propio (p. ej. USD 2/mes) cuando se apruebe el protocolo |
| Correo | `MAIL_MODE=local` o Brevo con remitente `staging@` y lista de destinatarios permitidos (`ALLOWED_EMAILS`) |
| Migraciones | Siempre primero en staging, con el mismo `npm run db:migrate` |

## 3. CD propuesto (no activado)

1. PR con CI en verde → revisión del propietario → unión a `main` (solo el propietario).
2. `main` construye una imagen Docker etiquetada con la versión y el commit (GitHub Container Registry, gratis para
   públicos).
3. Despliegue a staging automático; a producción **manual** con aprobación (GitHub Environments con revisor = propietario).
4. El servidor hace `docker pull` con una llave de despliegue de solo lectura; respaldo previo obligatorio; migraciones;
   `/api/health`; si falla, vuelve a la imagen anterior.
5. Registro de despliegues: etiqueta de imagen + fecha en `/home/deploy/despliegues.log` y en el PR.

Esto resuelve SEG-17 (hoy el despliegue depende de una llave sin passphrase en un Mac). Requiere: autorizar acceso al
servidor y crear la llave de despliegue.

## 4. Monitoreo y alertas sin contratar servicios

| Alerta | Cómo |
|---|---|
| Caída de la app | Cron cada 5 min en el servidor: `curl -fsS https://eat4fun.cl/api/health`; si falla 2 veces, correo con Brevo (ya contratado). Opcional gratis: Cloudflare Health Checks del plan gratuito o un monitor externo gratuito (requiere aprobación de la cuenta) |
| Errores 5xx | `docker logs` filtrado por la línea `[error]` (los logs no llevan datos de salud) y resumen diario por correo |
| Respaldo | El script de respaldo y la verificación semanal escriben una línea de estado; si falta la del día, correo |
| Disco | Cron diario `df -h /`; aviso sobre 80 % |
| Webhooks de pago | Conteo diario de webhooks rechazados (ya se registran) |
| Presupuesto de IA | Ya existe aviso por umbral en el panel; agregar correo al 80 % del tope mensual |

## 5. Indicadores del panel de administración

Disponibles con datos reales: cuentas registradas, estados (prueba, activa, pagada, vencida, pausada), grupos por
modalidad, consumo de IA por persona y total con costo, eventos de producto (seudónimos). **Faltan** (se proponen):
activos 7/30 días (de `session` y `meal_log`, solo conteos), conversión prueba→pago, cancelaciones, ingresos (de
`app.payment`), errores y disponibilidad (de los cron de arriba), estado del último respaldo verificado. El panel no
muestra perfil, diario, mediciones ni minutas de nadie; ver el detalle de una persona requeriría un procedimiento con
justificación y registro (decisión del propietario).
