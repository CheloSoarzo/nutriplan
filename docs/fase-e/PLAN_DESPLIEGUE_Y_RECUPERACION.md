# eat4fun — Plan de despliegue y recuperación en la infraestructura actual (fase E)

Fecha: 13/12/2026. **Decisión del propietario (13/12, 13:36 hora de Chile): eat4fun se queda en Vultr São Paulo, Brasil**,
en el servidor actual (2 vCPU, 4 GB de RAM, 100 GB). No se contrata ni se amplía nada. La migración a Santiago queda
como alternativa futura (`PLAN_MIGRACION_SANTIAGO.md`) y **no es requisito de lanzamiento**. Este plan **no se ha
ejecutado**: desplegar y modificar producción requieren autorización expresa.

## 1. Principios

1. **Un cambio a la vez.** Subir de versión no se mezcla con otros cambios de infraestructura.
2. **Respaldo verificado antes de tocar nada.** Un respaldo cuenta solo si pasó `scripts/restore-check.sh`.
3. **Escrituras detenidas durante la ventana**, con dos candados: la app (`E4F_MAINTENANCE=1` responde 503 a toda
   escritura, `src/proxy.ts`) y la base (`eat4fun_web` en solo lectura). Las lecturas siguen funcionando.
4. **Punto de decisión antes de abrir escrituras.** Hasta ese punto, volver atrás no pierde nada.
5. **Volver atrás nunca depende de reaplicar escrituras a mano** (sección 5).

## 2. Punto de partida (verificado en el ensayo E2 con una copia sintética)

- Migraciones 007 a 025 sobre una base con la forma de 0.6.0 y 5.000 cuentas: entre 38 y 105 ms cada una, cada una en
  su propia transacción (una falla deja la base como estaba antes de esa migración). Bloqueos exclusivos breves solo en
  `ai_usage`, `payment`, `user` y `user_state`.
- **Compatibilidad hacia atrás comprobada:** la app 0.6.0 corre sobre la base migrada hasta 025. Su suite E2E dio
  53 de 57, con las mismas 4 fallas que tiene sobre su propio esquema 001–006 (pruebas de 0.6.0 que dependen de la fecha
  y de textos de demostración). Por eso volver a la imagen anterior no requiere deshacer migraciones.
- Tamaño actual de la base: menos de 10 MB. Respaldo y restauración toman segundos.

## 3. Despliegue de 1.0.0-rc.1 (cuando se autorice)

| Paso | Qué | Verificación |
|---|---|---|
| 0 | Aviso en la app y por correo con 24 h de anticipación (ventana de 30 min, de noche) | — |
| 1 | Crear el rol de respaldo **sin contraseña**: `create role eat4fun_backup login bypassrls; grant pg_read_all_data to eat4fun_backup;`. Solo entra por el socket local del contenedor (`docker exec`), así que no existe una credencial BYPASSRLS que se pueda filtrar | `\du` |
| 2 | Revisar `app.env`: quitar variables sin uso, `E4F_MAINTENANCE` vacío, definir `MP_SANDBOX` según la decisión sobre Mercado Pago (`salesEnabled` sigue en `false`) | nombres de variables, sin valores |
| 3 | **Modo mantenimiento**: `E4F_MAINTENANCE=1` y reiniciar la app (la imagen 0.6.0 no lo trae: en esta primera vez se usa solo el candado de la base del paso 4) | `POST` → 503 |
| 4 | Candado en la base: `alter role eat4fun_web set default_transaction_read_only = on;` y cerrar sus conexiones (`pg_terminate_backend`) | una escritura de prueba falla |
| 5 | Respaldo final (`backup-db.sh`, cifrado con age) + `restore-check.sh` en una base temporal | «restauración OK» (filas y estructura) |
| 6 | Huellas antes: `db/ops/huellas.sql` (conteo y MD5 por tabla, solo lectura) | archivo `huellas-antes.txt` |
| 7 | `docker compose pull` de la imagen 1.0.0-rc.1 y `npm run db:migrate` (007–025) | «Base de datos al día» |
| 8 | Levantar la app nueva **todavía en mantenimiento**; `/api/health` = ok; pruebas de humo de lectura (portada, entrar, Hoy, minuta, PDF) con una cuenta del propietario | lista de humo firmada |
| 9 | **Punto de decisión**: si algo falla, vuelta atrás nivel 1. Si todo está bien, quitar el candado (`alter role eat4fun_web reset default_transaction_read_only`) y `E4F_MAINTENANCE` | `POST` de prueba OK |
| 10 | Prueba de humo con escrituras (registrar una comida, generar una minuta, PDF) y conciliación de pagos (sección 6) | — |
| 11 | Registrar el despliegue: versión, commit, hora y resultado | `despliegues.log` |

## 4. RPO y RTO

| Momento | RPO (datos que se pueden perder) | Por qué | RTO |
|---|---|---|---|
| Durante la ventana (pasos 3–9) | **0** | No hay escrituras; las huellas antes/después lo comprueban | 15 min (volver atrás nivel 1) |
| Después de abrir escrituras, **hoy** (volcado diario) | hasta 24 h | Solo hay volcados diarios | 1–2 h |
| Después de abrir escrituras, con el archivo continuo de WAL a R2 (plan de respaldos §2) | ≤ 5 min (`archive_timeout = 300`) | Recuperación a un punto en el tiempo | 1–2 h en el mismo servidor |
| Pérdida total del servidor | igual que la fila anterior | Copia externa en R2 | 4 h (servidor nuevo + restauración) |

## 5. Vuelta atrás sin reaplicar escrituras a mano

| Nivel | Cuándo | Cómo | Datos |
|---|---|---|---|
| 1 | Antes del punto de decisión (paso 9) | Volver a la imagen 0.6.0 y quitar el candado. Si la migración dejó la base en mal estado: restaurar el respaldo del paso 5 y comprobar con las huellas del paso 6 que es idéntica | Nada se pierde: no hubo escrituras |
| 2 | Después de abrir escrituras, por un problema de la app | Volver a la imagen 0.6.0 **sin tocar la base** (compatibilidad comprobada, sección 2). Lo que se escribió con 1.0.0-rc.1 queda guardado; lo que 0.6.0 no conoce (diario, minutas, grupos) espera en sus tablas hasta volver a subir | Nada se pierde. Ojo: 0.6.0 no tiene las correcciones de seguridad de A–E |
| 3 | Daño de datos (error que corrompe o borra) | Recuperación a un punto en el tiempo **justo antes del incidente** (WAL), en una base aparte; comparar con `huellas.sql`; cambiar la app a esa base. Después: `db/ops/reaplicar-bajas.sql` con el registro de bajas más reciente | Se pierde solo lo escrito después del incidente, que es justamente lo dañado. Sin WAL activo: lo escrito desde el último volcado diario |

Las cuentas eliminadas **no reaparecen** al restaurar una copia antigua: cada eliminación deja la huella SHA-256 del id
interno en `app.deletion_ledger` (migración 025, sin datos personales), el respaldo exporta ese registro aparte y
`reaplicar-bajas.sql` las vuelve a eliminar (`deletion-ledger.db.test.ts`).

## 6. Conciliación

- **Base**: `huellas.sql` antes y después de cada paso que copie o restaure datos. Que coincidan todas las líneas
  significa que la copia es idéntica. Se probó con una copia idéntica (50 tablas iguales) y con un cambio de una sola
  fila, que se detectó.
- **Pagos**: los avisos de Mercado Pago que llegan durante la ventana reciben 503 y Mercado Pago los reintenta. Al
  terminar, revisar los pagos `created` de las últimas 48 h: el servidor consulta cada orden a Mercado Pago antes de
  activar, así que es idempotente.
- **Sesiones y enlaces de acceso** se conservan (están en la base), así que nadie tiene que volver a entrar.

## 7. Latencia desde Chile

El servidor está en Brasil y Cloudflare responde desde su borde en Santiago. Para medir lo que ve una persona en Chile,
se ejecuta `tests/latencia/latencia-chile.sh` **desde un equipo en Chile**. El script hace 20 pedidos de solo lectura,
uno a la vez, a la portada, `/api/health` y `/privacidad`, e informa la conexión, el primer byte y el total (p50/p95).
No es una prueba de carga. Desde este entorno no se puede medir porque no llega a eat4fun.cl y no está en Chile. Como
referencia, la distancia Santiago–São Paulo suma unos 2.600 km por trayecto, y en la prueba de carga aislada el servidor
respondió Hoy en p50 490 ms con 50 personas a la vez (sin contar la red).

## 8. Capacidad del servidor actual (2 vCPU, 4 GB)

| Personas activas | ¿Alcanza? | Evidencia / condición |
|---|---|---|
| 100–500 | Sí | Prueba de carga aislada (4 vCPU): 50 personas simultáneas sin errores, 412 MB de RAM |
| 1.000 | Probablemente, con la cola de PDF | 150 simultáneas: CPU al 100 %, 602 MB, PDF en cola (503 con reintento). En 2 vCPU las latencias serían más altas: medir antes de abrir |
| 5.000 | No sin ampliar | Requiere autorización para ampliar (no se contrata nada ahora) |

La prueba se hizo en un contenedor de 4 vCPU que no es el servidor real; no reemplaza una medición en producción.
