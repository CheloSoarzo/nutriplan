# eat4fun — Plan de respaldos y recuperación (fase E2)

Fecha: 13/12/2026. **No se contrató nada ni se tocó el servidor.** Los precios vienen de las páginas oficiales consultadas
hoy y deben confirmarse en la consola antes de contratar. Procedimiento base: `docs/operacion/respaldos.md` (fase A).

## 1. Qué se probó (entorno aislado, PostgreSQL 17.12 en Docker)

| Paso | Resultado | Evidencia |
|---|---|---|
| Base sintética con la forma de 0.6.0 (migraciones 001–006): 5.000 cuentas, 100.000 mensajes, 50.000 líneas de uso de IA, 15.000 memorias | 55 MB en disco | `db/ops/ensayo/semilla-0.6.0.sql` |
| `pg_dump` con el dueño de las tablas (no superusuario) | **Falla** por FORCE RLS («query would be affected by row-level security policy») | riesgo A-2 confirmado |
| `pg_dump` con un rol de respaldo `eat4fun_backup` (`LOGIN BYPASSRLS` + `pg_read_all_data`, solo lectura) | OK | — |
| Respaldo cifrado (`scripts/backup-db.sh`, AES-256 + PBKDF2 200.000 iteraciones, SHA-256) | 2,4 MB en 0,4 s (antes de migrar); 3,7 MB en 0,9 s (después de 007–023 y catálogo) | — |
| Restauración completa en una base nueva (`scripts/restore-check.sh`) | Mismas filas en todas las tablas **y** mismas políticas, FORCE RLS, permisos, funciones y dueños (125 objetos antes, 696 después); 2,0 s | salida del script |
| Prueba funcional de la base restaurada | **443/443** pruebas unitarias y de base de datos; **24/24** E2E (minutas, diario, grupos) con el rol restringido `eat4fun_web` | — |
| Vuelta atrás: restaurar el respaldo previo a la migración | Base con 6 migraciones, 5.000 cuentas y 100.000 mensajes intactos | — |

**Hallazgo corregido:** el script anterior respaldaba con `--no-owner --no-privileges`. Una base restaurada así quedaba
sin los permisos de `eat4fun_web` y la app no habría podido leerla. Desde E2 el respaldo conserva dueños y permisos, y la
verificación compara también la estructura de seguridad. Un archivo de respaldo **solo se considera válido si pasó
`restore-check.sh`**, no porque exista.

## 2. Estrategia propuesta

| Elemento | Propuesta |
|---|---|
| Frecuencia | Diario 03:30 (hora de Santiago) + uno antes de cada despliegue y de cada migración |
| Retención local (servidor) | 7 días (hoy 14; bajar reduce datos borrados que siguen en copias) |
| Retención externa | 30 diarios + 12 semanales (domingo) + 12 mensuales (día 1); los mensuales a 12 meses a revisar con abogado/a |
| Cifrado | En el servidor, antes de salir (AES-256, clave en archivo `0600` fuera del repo). La clave se guarda **también fuera del servidor** (gestor de contraseñas del propietario); sin ella el respaldo es inútil |
| Acceso | Rol de base `eat4fun_backup` solo lectura; credencial del almacenamiento externo **solo de escritura** (sin borrar ni listar) en el servidor; una segunda credencial de lectura solo en el equipo del propietario |
| Protección contra borrado | Bloqueo de retención del bucket (R2 *bucket locks* o B2 *object lock*) por 30 días: ni un atacante en el servidor puede borrar las copias |
| Integridad | SHA-256 junto a cada archivo; `restore-check.sh` semanal automático en el servidor (o en staging) y mensual manual con registro |
| Alertas (sin servicios nuevos) | El script escribe una línea de estado; un *healthcheck* de la app (`/api/health`, E2 staging) informa la edad del último respaldo verificado; correo con Brevo (ya contratado) si falla el respaldo o la verificación |
| RPO / RTO | RPO 24 h (diario). RTO 4 h en servidor nuevo: crear servidor (30 min), Docker + Postgres (30 min), restaurar (< 1 min con el volumen actual), app + DNS (30 min) y verificación |

## 3. Almacenamiento externo: alternativas (no contratado)

| Opción | Precio publicado (13/12/2026) | Volumen esperado | Costo mensual estimado | Notas |
|---|---|---|---|---|
| **Cloudflare R2** (recomendado) | USD 0,0185/GB-mes (sube desde USD 0,015 el 1/1/2027); 10 GB-mes, 1 M operaciones clase A y 10 M clase B gratis; sin costo de salida | 54 copias × 4–40 MB ≈ 0,2–2 GB | **USD 0** (dentro del nivel gratuito) | Misma cuenta Cloudflare que ya usa el DNS; *bucket locks* para retención; jurisdicción elegible (UE o automática) |
| Backblaze B2 | USD 6,95/TB-mes; 10 GB gratis; salida gratis hasta 3× lo almacenado | igual | USD 0 | Object lock disponible; otra cuenta y otro proveedor |
| Vultr Object Storage | Plan base de pago fijo (confirmar en consola) | igual | ~USD 5–6 | Mismo proveedor que el servidor: no protege de una falla de la cuenta |

Con 5.000 personas activas y diario de comidas (≈1,5 MB/persona/año) la base llegaría a ≈8 GB/año sin comprimir; los
respaldos comprimidos y cifrados seguirían cerca del nivel gratuito de R2 durante el primer año.

## 4. Procedimiento de restauración (resumen)

1. Servidor nuevo con Docker y la misma versión mayor de PostgreSQL (17).
2. Crear roles: `eat4fun` (dueño), `eat4fun_app` (NOLOGIN), `eat4fun_web` (LOGIN, miembro de `eat4fun_app`),
   `eat4fun_backup` (LOGIN BYPASSRLS + `pg_read_all_data`).
3. Descargar el respaldo y su `.sha256` con la credencial de lectura; `sha256sum -c`.
4. Descifrar y `pg_restore --exit-on-error` como superusuario en una base vacía (conserva dueños y permisos).
5. `scripts/restore-check.sh` contra el respaldo (filas + estructura de seguridad).
6. Pruebas de humo: login, minuta, diario, PDF; luego DNS.

## 5. Decisiones pendientes del propietario

1. Aprobar R2 (costo esperado USD 0) y crear el bucket con su cuenta Cloudflare.
2. Retención de mensuales (12 meses) frente a la promesa de borrado (hoy «hasta 14 días») — revisión legal.
3. Dónde guardar la clave de cifrado fuera del servidor.
4. Ejecutar en producción: crear `eat4fun_backup`, cambiar el cron al nuevo script (requiere autorizar acceso al servidor).
