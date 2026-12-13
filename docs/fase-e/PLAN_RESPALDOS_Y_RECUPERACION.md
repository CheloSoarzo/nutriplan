# eat4fun — Plan de respaldos y recuperación (fase E2, estrategia definitiva propuesta en E3)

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

## 2. Estrategia definitiva propuesta (servidor actual en São Paulo; nada contratado)

| Elemento | Propuesta | Estado |
|---|---|---|
| **Retención (resuelve la contradicción)** | **14 días en total**, igual que lo que ya informa la política de privacidad: 7 volcados diarios en el servidor, 14 volcados diarios en R2 y 7 días de WAL. **Se eliminan las copias semanales y mensuales de 12 meses** de la propuesta E2. Si el propietario quiere una retención mayor, antes debe aprobarla la revisión legal y cambiar el texto de privacidad | Decisión del propietario |
| Volcado diario | 03:30 hora de Chile + uno antes de cada despliegue y migración | `scripts/backup-db.sh` |
| Recuperación a un punto en el tiempo (RPO ≤ 5 min) | Archivo continuo de WAL con **WAL-G** hacia R2 (`archive_mode=on`, `archive_timeout=300`), un respaldo base semanal y WAL de 7 días. Requiere una imagen de PostgreSQL con WAL-G (Dockerfile propio) y un reinicio de PostgreSQL: necesita autorización | Diseño; probar primero en staging |
| Cifrado y clave **fuera del servidor** | **age con clave pública**: el servidor guarda solo la clave pública (`BACKUP_AGE_RECIPIENT`), así que puede cifrar pero no descifrar. La clave privada queda en el equipo del propietario y en una copia sin conexión (papel o llave USB en un lugar seguro), nunca en el servidor ni en el repositorio. WAL-G usa el mismo criterio (cifrado con clave pública) | **Probado**: respaldo `.dump.age` restaurado con `restore-check.sh` (695 objetos iguales); sin la clave privada no se puede descifrar |
| Rol BYPASSRLS | `eat4fun_backup` **sin contraseña**, solo por el socket local del contenedor (`docker exec`). No existe una credencial BYPASSRLS que copiar; usarlo exige el mismo acceso que administrar Docker. `CONNECTION LIMIT 2`, sin uso por la app | Diseño (rol probado en el ensayo) |
| Escribir sin poder borrar | R2 entrega tokens de «lectura y escritura» que incluyen borrar. Por eso se usa un **bloqueo de retención del bucket** (R2 *bucket locks*) de 14 días: ni con el token se pueden borrar ni sobrescribir copias de menos de 14 días (Cloudflare responde 409). Una regla de ciclo de vida borra al día 15. Token limitado a ese bucket | Verificado en la documentación oficial de R2 (13/12/2026); falta probarlo en una cuenta real |
| No reactivar cuentas eliminadas | Registro de bajas `app.deletion_ledger` (migración 025, solo la huella SHA-256 del id interno y la fecha). Cada respaldo lo exporta aparte (`bajas-*.csv`); después de restaurar se ejecuta `db/ops/reaplicar-bajas.sql` con el **más reciente** | **Probado** en PG16 y PG17 (`deletion-ledger.db.test.ts`) |
| Integridad | SHA-256 por archivo; `restore-check.sh` semanal (filas + estructura de seguridad); `db/ops/huellas.sql` para comparar origen y copia | Probado |
| Alertas | Línea de estado por respaldo; `/api/health`; correo con Brevo si falta el respaldo o la verificación del día | Diseño (`MONITOREO_Y_ALERTAS.md`) |
| Respaldos de Vultr (instantáneas del servidor) | Se mantienen como segunda capa (el propietario ya los paga). Están en el mismo proveedor y no reemplazan la copia externa | Sin verificar desde dentro del servidor |

## 3. Almacenamiento externo: verificación al 13/12/2026 (no contratado)

| Punto | Cloudflare R2 (preferente, aprobado como alternativa técnica) |
|---|---|
| Precio | USD 0,015/GB-mes hasta el 31/12/2026 y USD 0,0185 desde el 1/1/2027 (las cuentas de pago por uso existentes mantienen 0,015 hasta el 15/3/2027). Nivel gratuito: 10 GB-mes, 1 M operaciones clase A y 10 M clase B. Sin costo de salida |
| Volumen esperado | 14 volcados de 3–40 MB + 7 días de WAL comprimido ≈ 0,1–2 GB. Con `archive_timeout=300` son ≤ 300 subidas de WAL al día (~9.000 al mes, clase A) → **USD 0** dentro del nivel gratuito |
| Jurisdicción | R2 **no tiene región en Sudamérica**. Las ubicaciones posibles son Norteamérica, Europa, Asia-Pacífico y Oceanía; las jurisdicciones con garantía de residencia son `eu`, `us` y `fedramp`. La jurisdicción se elige al crear el bucket y no se puede cambiar. **Recomendación: `eu`**, porque es un marco de protección de datos comparable. Es una **segunda transferencia internacional** (los respaldos cifrados quedarían fuera de Brasil): debe entrar en la revisión legal y en la política de privacidad **antes** de activarla |
| Condiciones | Bloqueos de retención por prefijo, por plazo o indefinidos, que tienen prioridad sobre el ciclo de vida. Mientras haya bloqueos el bucket no se puede vaciar. Hay que revisar los términos de Cloudflare (acuerdo de procesamiento de datos) dentro del paquete legal |
| Alternativas | Backblaze B2 (USD 6,95/TB, 10 GB gratis, object lock) o Vultr Object Storage (mismo proveedor, ~USD 5–6/mes y no protege de una falla de la cuenta) |

## 4. Procedimiento de restauración (resumen)

1. Servidor nuevo con Docker y la misma versión mayor de PostgreSQL (17).
2. Crear roles: `eat4fun` (dueño), `eat4fun_app` (NOLOGIN), `eat4fun_web` (LOGIN, miembro de `eat4fun_app`),
   `eat4fun_backup` (LOGIN BYPASSRLS + `pg_read_all_data`).
3. Descargar el respaldo y su `.sha256` con la credencial de lectura; `sha256sum -c`.
4. Descifrar y `pg_restore --exit-on-error` como superusuario en una base vacía (conserva dueños y permisos).
5. `scripts/restore-check.sh` contra el respaldo (filas + estructura de seguridad).
6. Pruebas de humo: login, minuta, diario, PDF; luego DNS.

## 5. Decisiones pendientes del propietario

1. Aprobar la retención de 14 días en total (sin mensuales de 12 meses), o pedir una retención mayor con revisión legal.
2. Aprobar R2 con jurisdicción `eu` (costo esperado USD 0), crear el bucket con bloqueo de 14 días y el token limitado
   a ese bucket (lo hace el propietario con su cuenta de Cloudflare), y actualizar la política de privacidad antes.
3. Generar el par de claves age en su equipo y guardar la clave privada sin conexión.
4. Autorizar en el servidor: crear `eat4fun_backup` sin contraseña, cambiar el respaldo diario al nuevo script, ubicar
   qué programa hoy los respaldos y, más adelante, activar WAL-G (requiere reiniciar PostgreSQL).
