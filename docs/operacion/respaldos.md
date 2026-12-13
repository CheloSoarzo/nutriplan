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

## 6. Fase B (0.8.0): migraciones, permisos y verificación

Migraciones nuevas (solo agregan tablas, columnas e índices; no borran ni cambian filas existentes):

| Archivo | Qué agrega |
|---|---|
| `010_meal_log.sql` | `app.custom_food`, `app.meal_log`, `app.meal_log_item` (RLS forzada, claves foráneas en cascada, idempotencia) |
| `011_daily_target.sql` | `app.daily_target`: objetivo congelado de cada día ya pasado |
| `012_water_log.sql` | `app.water_log` |
| `013_state_versions.sql` | columna `versions` en `app.user_state` (conflictos entre dispositivos) |
| `014_ai_reservation.sql` | `app.ai_reservation`: reservas de presupuesto de IA, sin contenido ni id real |

Las tablas con datos de la persona se usan con `set local role eat4fun_app`, así que `eat4fun_web` debe pertenecer
a `eat4fun_app` (ya lo exige la fase A). `app.ai_reservation` no tiene RLS y la migración da permiso directo a
`eat4fun_web` si el rol existe. Los respaldos (`pg_dump` del esquema `app` y `public`) incluyen las tablas nuevas
sin cambios en los scripts; `restore-check.sh` cuenta filas de todas las tablas de `app`.

Verificación de solo lectura adicional (con autorización de Chelo):

```sh
# Versión de PostgreSQL y migraciones aplicadas
docker compose -f /opt/eat4fun/docker-compose.yml exec -T postgres psql -U eat4fun -Atc \
  "select version(); select name from schema_migrations order by name"
# Permisos sobre las tablas nuevas (después de migrar)
docker compose -f /opt/eat4fun/docker-compose.yml exec -T postgres psql -U eat4fun -Atc \
  "select pg_has_role('eat4fun_web','eat4fun_app','member'),
          has_table_privilege('eat4fun_app','app.meal_log','insert'),
          has_table_privilege('eat4fun_web','app.ai_reservation','insert')"
# RLS forzada en las tablas nuevas
docker compose -f /opt/eat4fun/docker-compose.yml exec -T postgres psql -U eat4fun -Atc \
  "select relname, relrowsecurity, relforcerowsecurity from pg_class
    where relnamespace = 'app'::regnamespace and relkind = 'r' order by 1"
# Límites de IA (sin valores secretos) y modo de correo
sudo grep -E '^(AI_LIMIT_PER_[A-Z]+|AI_RESERVATION_USD|MAIL_MODE|NEXT_PUBLIC_APP_TIME_ZONE)=' /opt/eat4fun/app.env
# Proveedor OAuth: ¿hay tokens guardados? (solo cuenta filas, no muestra valores)
docker compose -f /opt/eat4fun/docker-compose.yml exec -T postgres psql -U eat4fun -Atc \
  "select count(*) filter (where \"accessToken\" is not null or \"refreshToken\" is not null or \"idToken\" is not null)
     from public.account"
```

(La tabla `schema_migrations` la crea `scripts/db-migrate.mjs`.)

## 6 bis. Fase C1: migraciones 015 y 016

| Archivo | Qué agrega |
|---|---|
| `015_food_catalog.sql` | `app.food` (catálogo, solo lectura para la app) y `app.catalog_import` (registro de importaciones) |
| `016_food_preferences.sql` | `app.food_preference`, `app.preference_version`, `app.favorite`, `app.food_search` (RLS forzada, cascada al borrar la cuenta) |

`scripts/db-migrate.mjs` importa `db/catalog/catalogo.json` al final (incremental: solo inserta o actualiza lo que
cambió). No borran ni modifican filas existentes de personas. Verificación de solo lectura después de migrar:

```sh
docker compose -f /opt/eat4fun/docker-compose.yml exec -T postgres psql -U eat4fun -Atc \
  "select count(*) filter (where active), max(catalog_version) from app.food;
   select has_table_privilege('eat4fun_app','app.food','update'),
          has_table_privilege('eat4fun_app','app.favorite','insert')"
```

(Lo esperado: 616 activos; `false` para escribir el catálogo y `true` para favoritos.)


## 6 ter. Fase C2: migración 017

| Archivo | Qué agrega |
|---|---|
| `017_meal_plans.sql` | `app.meal_plan`, `app.meal_plan_version` (la app solo lee e inserta), `app.shopping_item`, `app.food_unit` (RLS forzada, cascada al borrar la cuenta) |

Solo crea tablas nuevas; no toca filas existentes. Verificación de solo lectura después de migrar:

```sh
docker compose -f /opt/eat4fun/docker-compose.yml exec -T postgres psql -U eat4fun -Atc \
  "select has_table_privilege('eat4fun_app','app.meal_plan_version','update'),
          has_table_privilege('eat4fun_app','app.meal_plan','insert')"   # esperado: f, t
```

## 6 quater. Fase C3: migración 018

| Archivo | Qué agrega |
|---|---|
| `018_real_life.sql` | `app.pantry_item`, `app.leftover`, `app.food_price`, `app.food_budget`, `app.meal_prep` (RLS forzada, cascada al borrar la cuenta) y columnas `buy_text`, `price_clp`, `transferred_at` en `app.shopping_item` |

Solo crea tablas y columnas nuevas (con valores nulos); no toca filas existentes. Requiere respaldo verificado antes.
Verificación de solo lectura después de migrar:

```sh
docker compose -f /opt/eat4fun/docker-compose.yml exec -T postgres psql -U eat4fun -Atc \
  "select relname, relforcerowsecurity from pg_class
    where relnamespace = 'app'::regnamespace
      and relname in ('pantry_item','leftover','food_price','food_budget','meal_prep')"   # esperado: 5 filas con t
```

## 6 quinquies. Fase C4: migraciones 019, 020 y 021

| Archivo | Qué agrega |
|---|---|
| `019_households.sql` | Grupos «Comamos juntos»: `app.household`, `household_member`, `household_invite` (solo hashes de token y código), `household_planning_profile`, `household_audit`, `commercial_config` (versionada) y `product_event` (métricas sin datos de salud). Funciones SECURITY DEFINER con `search_path = app, pg_temp`, `execute` solo para `eat4fun_app`. Índices del panel en `"user"` |
| `020_household_planning.sql` | Minuta del grupo (`household_plan`, versiones inmutables, porciones por persona, respuestas), compras, necesidades individuales, presupuesto y movimientos de despensa. Columna `household_id` (nula) en `pantry_item` y `food_price`; la política personal queda limitada a `household_id is null` |
| `021_c4_admin.sql` | Lectura de totales de grupos para `eat4fun_web` (si existe), índices del panel y `app.set_household_tier` |

No modifica ni borra filas existentes (las despensas y precios actuales quedan con `household_id` nulo, o sea
personales, como hoy). Requiere respaldo verificado antes. Verificación de solo lectura después de migrar:

```sh
docker compose -f /opt/eat4fun/docker-compose.yml exec -T postgres psql -U eat4fun -Atc \
  "select relname, relforcerowsecurity from pg_class
    where relnamespace = 'app'::regnamespace and relname like 'household%' order by 1"   # todas con t
docker compose -f /opt/eat4fun/docker-compose.yml exec -T postgres psql -U eat4fun -Atc \
  "select proname, prosecdef, proconfig from pg_proc
    where pronamespace = 'app'::regnamespace and proname like '%household%'"           # prosecdef t y search_path fijo
```

Si producción se conecta como `eat4fun_web`, confirmar además `pg_has_role('eat4fun_web','eat4fun_app','member')`
y que exista la política `web_admin_read` en `app.household` (la crea 021).

## 7. Tokens de Google guardados (opcional, con respaldo previo)

eat4fun solo usa Google para entrar; no llama a APIs de Google en nombre de la persona. Desde la 0.8.0 los
tokens que entrega Google no se guardan (se borran antes de escribir la fila y, si alguno llegara, se cifran).
Los tokens guardados por versiones anteriores siguen en `public.account`. Borrarlos no cierra sesiones ni impide
entrar (la sesión vive en `public.session`). Si Chelo lo autoriza, después de un respaldo verificado:

```sql
update public.account
   set "accessToken" = null, "refreshToken" = null, "idToken" = null,
       "accessTokenExpiresAt" = null, "refreshTokenExpiresAt" = null
 where "providerId" = 'google';
```

## 8. Copia fuera del servidor: alternativas (no contratadas)

Precios de lista consultados el 13/12/2026; son estimaciones a confirmar en la página de cada proveedor antes de
decidir. Los respaldos ya salen cifrados de `backup-db.sh` (la clave no viaja con la copia).

| Opción | Costo estimado con ~1–5 GB | Notas |
|---|---|---|
| Cloudflare R2 | USD 0 (10 GB gratis al mes; luego ~USD 0,015/GB-mes) | Ya hay cuenta Cloudflare; sin cobro por salida. https://developers.cloudflare.com/r2/pricing/ |
| Backblaze B2 | < USD 1/mes (~USD 6/TB-mes, cobro por GB) | Compatible S3, bloqueo de objetos. https://www.backblaze.com/cloud-storage/pricing |
| Vultr Object Storage | desde ~USD 18/mes | Misma cuenta que el servidor; mínimo mensual alto para este volumen. https://www.vultr.com/products/object-storage/ |

Recomendación técnica: R2 (costo cero a este volumen y cuenta ya existente), con una llave de acceso limitada a
un solo bucket y retención de 30 días. Requiere aprobación de Chelo.
