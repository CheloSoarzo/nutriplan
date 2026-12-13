# eat4fun · Informe fase B: núcleo nutricional real (0.8.0)

Fecha: 13/12/2026 · Rama `claude/project-thread-rnp1ff` · PR 9 (borrador) · **No desplegado, no unido a main.**
Sin cobros nuevos, sin cambios en topes de IA, sin acceso al servidor, sin servicios contratados.

## 1. Resumen

- La persona ya puede **registrar lo que comió** y el registro vive en **PostgreSQL**: a mano, por texto, desde el plan («Me la comí tal cual»), desde el asistente y desde la foto (estas dos siempre con revisión y botón de confirmar).
- **El servidor calcula** energía y macros con valores guardados por alimento (Atwater 4/4/9). Lo que mande el navegador como nutrientes se ignora.
- **Hoy** y el nuevo **Diario** muestran consumido, restante y excedido con datos del servidor, al tiro, en todos los dispositivos. Funcionan sin Gemini.
- **Lo desconocido no se inventa:** «café con leche» o «porotos con riendas» quedan pendientes; hay que buscar el alimento o crearlo con datos de etiqueta. Nunca se guarda en 0 kcal.
- **Agua** real con unidades configurables, sin meta universal y con aviso en enfermedad renal.
- El **asistente** responde con el diario real (cuánto queda, proteínas, qué comí hoy y ayer, qué comer de once, cuánto falta) a partir de un resumen que arma el servidor.
- Correcciones de la fase A pedidas: planes automáticos bloqueados en enfermedad renal, embarazo o lactancia y TCA; retiro del consentimiento de datos de salud; `/dev/correos` apagado siempre en producción; `?q=` ya no envía solo; memoria como datos; tokens de Google no se guardan.

## 2. Caso obligatorio 2.200 kcal (evidencia)

Prueba `src/server/meals.db.test.ts` («caso obligatorio 2.200»), con un alimento de 100 kcal/100 g, ejecutada en PostgreSQL 16 y 17:

| Paso | Consumido | Restante |
|---|---|---|
| Inicio | 0 | 2.200 |
| Desayuno 450 | 450 | 1.750 |
| Almuerzo 750 | 1.200 | 1.000 |
| Cena 800 | 2.000 | 200 |
| Borrar almuerzo | 1.250 | 950 |
| Editar cena a 900 (versión 2) | 1.350 | 850 |
| Mover desayuno a ayer | 900 (ayer: 450) | 1.300 |
| Colación 1.500 | 2.400 | −200 (excedido, mensaje neutro) |

En el navegador (`tests/e2e/diario.spec.ts`), arroz 200 g = 253 kcal calculado por el servidor y descontado en Hoy y el Diario sin recargar.

## 3. Base de datos (migraciones 010–014)

| Tabla | Contenido | Protección |
|---|---|---|
| `app.custom_food` | Alimentos propios por 100 g o 100 ml, fuente (etiqueta, persona, estimado), unidad casera | RLS forzada, FK a `user` en cascada, nombre único por persona |
| `app.meal_log` | Fecha local, hora, zona horaria, momento, origen, comida del plan, totales, `idempotency_key`, `version` | RLS forzada, índice único parcial de idempotencia, índice por persona y fecha |
| `app.meal_log_item` | Alimento (`catalog:` o `custom:`), gramos, unidad, **copia de valores por 100 g** al registrar, nutrientes calculados | RLS forzada; solo se insertan ítems en comidas propias |
| `app.daily_target` | Objetivo base congelado por día y versión del perfil | RLS forzada |
| `app.water_log` | Mililitros, unidad, idempotencia, versión | RLS forzada |
| `app.user_state.versions` | Versión por sección del estado | (tabla existente) |
| `app.ai_reservation` | Reservas de presupuesto de IA (hash de persona, monto, vencimiento); sin contenido | Sin datos personales; permiso directo a `eat4fun_web` |

Las migraciones solo agregan; no modifican ni borran filas. Detalle, permisos y verificación: `docs/operacion/respaldos.md` §6.

## 4. Inventario de endpoints nuevos o cambiados

| Ruta | Métodos | Requisitos |
|---|---|---|
| `/api/meals` | GET (`date` o `from`/`to` ≤ 62 días), POST (201 nuevo, 200 duplicado) | Leer: sesión + consentimiento. Escribir: mismo origen + acceso vigente + consentimiento |
| `/api/meals/[id]` | GET, PATCH (exige `version`; 409 con la versión actual), DELETE (`?version`) | Ídem |
| `/api/day` | GET balance del día | Sesión + consentimiento |
| `/api/foods` | GET búsqueda (catálogo + propios), POST crear propio | Ídem |
| `/api/foods/[id]` | DELETE | Ídem (los registros ya hechos conservan su copia) |
| `/api/water`, `/api/water/[id]` | GET, POST, PATCH, DELETE | Ídem |
| `/api/state` | GET devuelve versiones; PATCH con `base` (409 con conflictos) | Perfil sin consentimiento; el resto lo exige |
| `/api/chat` | POST solo acepta mensaje e imagen; contexto armado en el servidor | Consentimiento de salud; reserva de presupuesto |
| `/api/memory` | DELETE exige mismo origen | Ver/borrar no exige acceso ni consentimiento |
| `/api/account/export` | Formato `eat4fun-exportacion-v2` (diario, alimentos propios, objetivos por día, agua) | Siempre disponible |

El asistente **no escribe** en la base: propone una acción `logMeal` que abre la pantalla de revisión; guarda la persona.

## 5. Matriz funcional

| Requisito | Estado | Prueba |
|---|---|---|
| Registro manual con búsqueda | Hecho | E2E «registro manual» |
| Registro por texto, desconocidos sin inventar | Hecho | E2E «texto…café con leche», unitarias del parser |
| «Me la comí tal cual» sin duplicar | Hecho | E2E «plan», BD «origen plan» |
| Asistente / foto con confirmación | Hecho | E2E «asistente», BD «logMeal no guarda» |
| Editar, cambiar fecha, borrar, días pasados | Hecho | E2E «diario», BD 2.200 |
| Balance inmediato en Hoy y Diario | Hecho | E2E, BD |
| Objetivos históricos y entrenamiento retroactivo sin doble conteo | Hecho | BD «objetivos históricos» |
| Medianoche, zona horaria, cambio de hora | Hecho | Unitarias `dates.test.ts` |
| Agua sin meta universal, restricción renal | Hecho | E2E «agua», BD |
| Varios dispositivos y conflictos | Hecho | E2E «dos dispositivos», BD «estado dos sesiones» |
| Sin conexión sin éxito falso, reintento sin duplicar | Hecho | E2E «sin conexión» |
| Sin IA el diario funciona | Hecho | E2E «sin asistente» |
| Aislamiento entre cuentas (API y RLS) | Hecho | E2E «aislamiento», BD |
| Asistente responde las 6 preguntas con datos reales | Hecho (motor local) | BD «snapshot»; **Gemini real no verificado** |
| Planes bloqueados (renal, embarazo/lactancia, TCA) | Hecho | Unitarias `targets`, E2E captura 06 |
| Retirar consentimiento de salud | Hecho | E2E «revocar consentimiento» |
| Exportar y eliminar incluyen datos nuevos | Hecho | BD «exportar/eliminar en cascada» |
| Presupuesto IA concurrente y persistente | Hecho | BD «reservas» |
| Catálogo ≥ 500 alimentos | Fase C | — |

## 6. Pruebas

| Conjunto | Resultado | Archivo |
|---|---|---|
| TypeScript (`tsc`) | 0 errores | — |
| `next build` | OK | — |
| Vitest con PostgreSQL 16 (dueño sin superusuario) | **227/227** | `pruebas/vitest-pg16.txt` |
| Vitest con PostgreSQL 17.12 (Docker, dueño sin superusuario) | **227/227** | `pruebas/vitest-pg17.txt` |
| Vitest sin base | 199 pasan, 28 omitidas (las de BD) | `pruebas/vitest-sin-bd.txt` |
| Playwright (iPhone 15 Pro) contra PG17 | **79/79** | `pruebas/e2e-pg17.txt` |

Antes: 184 unitarias y 63 E2E. No se borró ninguna prueba; se ajustaron las que dependían de la fecha fija, del envío automático con `?q=` y del formato de exportación v1. Gemini no se llamó en ninguna prueba (proveedor de prueba local); por lo tanto **Gemini real con la fase B no está verificado**.

## 7. Capturas (`capturas/`)

01 Hoy con registro · 02 Diario · 03 Registro manual · 04 Texto con alimento desconocido · 05 Registro desde el asistente · 06 Plan bloqueado · 07 Conflicto entre dispositivos · 08 Consentimiento retirado.

## 8. Infraestructura (sin acceder al servidor)

- Comandos de verificación de solo lectura (versión de PostgreSQL, migraciones, permisos de `eat4fun_web`, RLS forzada, límites de IA, tokens de Google guardados): `docs/operacion/respaldos.md` §4 y §6.
- Tokens de Google existentes: SQL opcional para borrarlos con respaldo previo en §7. No se ejecutó.
- Copia externa cifrada, **no contratada** (precios de lista al 13/12, a confirmar):

| Opción | Costo estimado (1–5 GB) |
|---|---|
| Cloudflare R2 | USD 0 (10 GB gratis/mes), luego ~USD 0,015/GB-mes |
| Backblaze B2 | menos de USD 1/mes (~USD 6/TB-mes) |
| Vultr Object Storage | desde ~USD 18/mes |

Recomendación: R2 (ya hay cuenta Cloudflare, costo cero a este volumen). Requiere tu aprobación.

## 9. Riesgos pendientes

1. **Gemini real no verificado** con el diario y la acción `logMeal`; probar con una cuenta de prueba antes de abrirlo.
2. **Valores del catálogo** son de demostración (27 alimentos); el catálogo real ≥ 500 con fuente es fase C.
3. **Reglas nutricionales no validadas clínicamente** (objetivos, bloqueos, agua); requieren revisión profesional.
4. **Producción no verificada:** versión de PostgreSQL, membresía de `eat4fun_web` en `eat4fun_app` y permisos de la fase A siguen pendientes de la revisión de solo lectura.
5. **Tokens de Google antiguos** siguen guardados hasta que autorices el SQL de §7.
6. **Respaldos solo en el mismo servidor** hasta decidir la copia externa.
7. Las cuentas existentes deberán volver a aceptar «datos de salud» si no lo hicieron en la fase A; sin eso, el diario no se habilita.
8. Datos de salud reales en São Paulo: sigue pendiente mover a Santiago y la revisión legal.

## 10. Para desplegar (cuando lo autorices)

1. Respaldo verificado (`backup-db.sh` + `restore-check.sh`).
2. Migraciones 007–014 (fase A + B), en orden.
3. Revisión de solo lectura (§4 y §6 de respaldos.md).
4. Vuelta atrás: versión anterior; las tablas nuevas no afectan a la 0.7.0 ni a la 0.6.0.

Quedo detenido hasta tu autorización para la fase C.
