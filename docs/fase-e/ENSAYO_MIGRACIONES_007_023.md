# eat4fun — Auditoría y ensayo de las migraciones 007–023 (fase E2)

Fecha: 13/12/2026. Ensayo en una **copia aislada sintética** (PostgreSQL 17.12, Docker local). **No se aplicó nada en
producción.** Base de partida: migraciones 001–006 (estado 0.6.0 publicado) + 5.000 cuentas sintéticas
(`db/ops/ensayo/semilla-0.6.0.sql`). Migraciones aplicadas como el dueño `eat4fun` **sin superusuario** (lo más estricto).

## 1. Resultados por migración

| Migración | Qué hace | Duración (5.000 cuentas) | Bloqueo exclusivo sobre tablas con datos | Reversible |
|---|---|---|---|---|
| 007 usage_owner_policy | Política del dueño en `ai_usage` (SEG-08), execute de `usage_lines` | 42 ms | `ai_usage` (instantáneo) | Sí (drop policy) |
| 008 consent | Tabla `consent` + RLS | 44 ms | — | Sí (drop table; se pierden consentimientos) |
| 009 payment_retention | FK de pagos `on delete set null` (pago anónimo al borrar cuenta) | 43 ms | `payment`, `"user"` (instantáneo) | Sí |
| 010 meal_log | Diario + alimentos propios | 49 ms | — | Sí (con pérdida del diario) |
| 011 daily_target | Objetivos históricos | 38 ms | — | Sí |
| 012 water_log | Agua | 47 ms | — | Sí |
| 013 state_versions | Columna `versions` con valor por defecto en `user_state` | 38 ms | `user_state` (sin reescritura: valor por defecto constante) | Sí (drop column) |
| 014 ai_reservation | Reservas atómicas de presupuesto | 41 ms | — | Sí |
| 015 food_catalog | Catálogo en PostgreSQL | 42 ms | — | Sí |
| 016 food_preferences | Preferencias, favoritos, búsquedas | 46 ms | — | Sí |
| 017 meal_plans | Minutas versionadas, compras, unidades | 47 ms | — | Sí |
| 018 real_life | Despensa, sobras, precios, presupuesto, meal prep | 51 ms | — | Sí |
| 019 households | Grupos, invitaciones, config comercial, eventos | 91 ms | — | Sí |
| 020 household_planning | Minuta/compras/despensa del grupo | 80 ms | — | Sí |
| 021 c4_admin | Lectura de administración, índices, `set_household_tier` | 105 ms | `ai_usage` (índice nuevo; 50.000 filas) | Sí |
| 022 invite_attempts | Límite de intentos en PostgreSQL | 46 ms | — | Sí |
| **023 web_role_grants (nueva, E2)** | Permisos de `eat4fun_web` en tablas de Better Auth + pertenencia a `eat4fun_app` | — | — | Sí (revoke) |
| Importación del catálogo (`db:migrate`) | 616 alimentos | 409 ms en total | — | Sí |

Total: menos de 1,5 s con 5.000 cuentas. Cada migración corre en su propia transacción (si falla, no deja nada a medias).
Con el volumen real de producción (decenas de cuentas) la ventana es de segundos; se propone igual una ventana anunciada
de 15 minutos con la app en modo mantenimiento para que no entren escrituras entre el respaldo y la migración.

## 2. Revisión de compatibilidad, permisos y RLS

- **Orden:** numeración estricta, sin dependencias hacia adelante; `schema_migrations` registra cada una.
- **Roles reales:** las migraciones dan permisos a `eat4fun_web` solo si el rol existe. **Hallazgo:** ninguna migración
  daba a `eat4fun_web` las tablas de Better Auth. Con una base creada desde cero y la app conectada como `eat4fun_web`,
  el login fallaba («permission denied for table verification»; 7 de 7 pruebas de C1 en rojo). Producción funciona, así
  que esos permisos se habrían dado a mano (no verificado). **Corregido con 023** y probado: luego 115/115 E2E con
  `eat4fun_web` (la primera corrida completa tuvo 1 corte de conexión intermitente en la descarga del PDF de meal prep,
  que pasó 3/3 sola y en la corrida completa siguiente, 115/115).
- **Permisos mínimos:** las tablas de personas solo con `SET LOCAL ROLE eat4fun_app` + `app.user_id`; `SECURITY DEFINER`
  con `search_path` fijo (`app, pg_temp`) y `execute` revocado a `public`; lectura amplia de `eat4fun_web` limitada a 4
  tablas de administración (021).
- **FK:** borrado en cascada desde `"user"` para datos de la persona; pagos con `set null` (009).
- **RLS:** FORCE en todas las tablas `app.*` de personas; verificado al comparar la estructura tras restaurar.
- **Bloqueos:** solo 4 tablas existentes reciben bloqueo exclusivo y por milisegundos.
- **Vuelta atrás:** la reversión real es restaurar el respaldo previo (probado). No hay scripts `down`: revertir a mano
  perdería datos nuevos (diario, consentimientos) y es más riesgoso que restaurar.

## 3. Procedimiento propuesto para producción (requiere autorización)

1. Auditoría de solo lectura del servidor (comandos en `AUDITORIA_SERVIDOR_COMANDOS.md`).
2. Crear `eat4fun_backup`; respaldo con el script nuevo; `restore-check.sh` OK en el servidor o en staging.
3. Ensayo en staging con una copia restaurada de producción (no la sintética).
4. Ventana: modo mantenimiento → respaldo final → `npm run db:migrate` → pruebas de humo → abrir.
5. Si algo falla: detener la app, restaurar el respaldo del paso 4 y volver a la imagen 0.6.0 (guardada).
