# Respaldos, restauración y verificación de producción (fase A, 13/12/2026)

Estado: **procedimiento y scripts listos y probados en una base local aislada. Nada de esto se ha ejecutado en
producción.** La configuración real del servidor (respaldo diario actual, rol de conexión, variables) sigue
**NO VERIFICADA** y debe revisarse con las consultas de solo lectura de la sección 4.

## 1. Objetivos

| Indicador | Meta propuesta (piloto) |
|---|---|
| RPO (pérdida máxima de datos) | 24 horas (respaldo diario) |
| RTO (tiempo para volver a estar en línea) | 4 horas en un servidor nuevo |
| Retención local | 14 días (igual que el respaldo actual informado) |
| Retención externa | 30 días diarios + 1 mensual por 12 meses (propuesta, requiere aprobar costo) |
| Prueba de restauración | mensual, con `scripts/restore-check.sh` |

## 2. Scripts

- `scripts/backup-db.sh`: `pg_dump` en formato *custom*, cifrado con AES-256 (`openssl enc -pbkdf2`), suma
  SHA-256, borrado de copias locales de más de `KEEP_DAYS` días y, si se define `BACKUP_S3_URI`, copia a un
  almacenamiento externo compatible con S3. Si `pg_dump` falla, no deja un archivo incompleto.
- `scripts/restore-check.sh`: verifica la suma, descifra, restaura en una base **temporal nueva** y compara el
  número de filas de cada tabla (`public` y `app`) con la base de origen; al final borra la base temporal.
  Nunca escribe en la base de origen.

Prueba hecha el 13/12/2026 en PostgreSQL 16 local (base `eat4fun_a` con 65 cuentas de prueba creadas por las
pruebas e2e): respaldo de 52 KB, restauración OK, mismas filas en todas las tablas.

### Hallazgo: el respaldo necesita un rol que vea todas las filas

Las tablas `app.*` tienen `FORCE ROW LEVEL SECURITY`. Con un dueño **sin** superusuario, `pg_dump` falla
(`query would be affected by row-level security policy`, comprobado localmente). Hoy producción usa el usuario de
la imagen Docker, que es superusuario, así que el respaldo actual probablemente funciona; si se endurece el rol,
el respaldo debe correr con un rol de respaldo con `BYPASSRLS` (por ejemplo `create role eat4fun_backup login
bypassrls` con `grant select` en las tablas), no con `eat4fun_web`.

## 3. Copia fuera del servidor (pendiente de decisión y costo)

El respaldo actual informado vive en el mismo servidor de Vultr (más los *backups* automáticos de Vultr, que
también dependen del mismo proveedor). Para que una falla del servidor, un borrado accidental o un compromiso no
se lleve todo, hace falta una copia en otro lugar. Opciones (precios por confirmar antes de contratar):

1. Vultr Object Storage en otra región (mismo proveedor, otra ubicación).
2. Un proveedor distinto compatible con S3 (por ejemplo Backblaze B2 o Cloudflare R2, ya que el DNS está en
   Cloudflare).

La clave de cifrado (`BACKUP_KEY_FILE`) debe guardarse **también fuera del servidor** (gestor de contraseñas de
Chelo): sin ella el respaldo no sirve.

**Requiere la aprobación de Chelo**: contratar el almacenamiento y programar la tarea (`cron` diario a las 03:30
como el actual).

## 4. Verificación de producción (solo lectura, pendiente)

Comandos para ejecutar en el servidor (`ssh eat4fun`) cuando Chelo lo autorice. Ninguno escribe ni muestra
valores secretos:

```sh
# Variables definidas (solo nombres, nunca valores)
sudo cut -d= -f1 /opt/eat4fun/app.env | sort
# Modo de datos y proveedores verificados (valores no secretos)
sudo grep -E '^(AI_DATA_MODE|AI_VERIFIED_PROVIDERS|AI_PROVIDER|MAIL_MODE|AI_BUDGET_[A-Z_]+|AI_USER_BUDGET_[A-Z_]+|AI_BUDGET_TOKENS_PER_DAY)=' /opt/eat4fun/app.env
# Respaldos existentes (nombres, tamaños y fechas)
ls -lh /var/backups/eat4fun* 2>/dev/null | tail; crontab -l | grep -i backup
# Rol con que se conecta la app y si es superusuario
docker compose -f /opt/eat4fun/docker-compose.yml exec -T postgres psql -U eat4fun -Atc \
  "select rolname, rolsuper, rolbypassrls from pg_roles where rolname like 'eat4fun%'"
# Permisos que necesita la fase A para el rol de la app (si producción usa eat4fun_web)
docker compose -f /opt/eat4fun/docker-compose.yml exec -T postgres psql -U eat4fun -Atc \
  "select has_function_privilege('eat4fun_web','app.usage_lines(timestamptz)','execute'),
          has_table_privilege('eat4fun_web','public.\"user\"','delete'),
          pg_has_role('eat4fun_web','eat4fun_app','member')"
```

(Las rutas y nombres de servicio son los de las notas del servidor; ajustarlos si difieren.)

## 5. Antes de desplegar la fase A en producción

1. Respaldo manual verificado (`backup-db.sh` + `restore-check.sh` en el servidor) **antes** de las migraciones.
2. Migraciones nuevas: `007_usage_owner_policy.sql`, `008_consent.sql`, `009_payment_retention.sql`. No borran
   ni modifican filas: agregan una política, una tabla y cambian la regla de la clave foránea de pagos
   (`on delete set null`).
3. Variables: en producción el modo de datos es siempre «reales» (aunque `AI_DATA_MODE` falte o diga otra cosa).
   Para que la IA siga funcionando, `AI_VERIFIED_PROVIDERS` debe incluir `gemini` y cada persona debe aceptar
   «IA en la nube» (en el registro o en Perfil). Las cuentas existentes vuelven a ver el paso de privacidad una
   vez (el permiso de IA antes vivía en el teléfono y no se migra).
4. Si producción se conecta como `eat4fun_web`: confirmar los permisos de la sección 4 (ejecutar
   `app.usage_lines`, borrar en `"user"` para eliminar cuentas, pertenecer a `eat4fun_app`).
5. Volver atrás: desplegar la versión anterior. Las migraciones son compatibles con la 0.6.0 (la tabla nueva y la
   política no la afectan); revertir 009 exige volver a `not null` solo si no hay pagos anonimizados.
