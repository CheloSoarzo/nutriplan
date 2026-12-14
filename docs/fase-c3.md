# EAT4FUN — Fase C, bloque C3: vida real, FUN, despensa, compras y meal prep

**Versión:** 0.9.0-c3 · **Fecha:** 13/12/2026 · **Rama:** `claude/project-thread-rnp1ff` · **PR:** #9 (borrador)
**Estado:** no desplegado, no unido a main, servidor de producción sin tocar. Sin cobros, sin servicios contratados,
sin cambios en el presupuesto de IA. Solo C3: C4 (pareja, familia, menores, paneles, integraciones, landing) espera
autorización.

> «Tu vida no tiene que adaptarse a una dieta. Tu alimentación tiene que adaptarse a tu vida.»

## 1. Resumen

| Tema | Resultado |
|---|---|
| Modo vida real | Una entrada clara en **Hoy** y en **Plan** (`/vida-real`) con 6 flujos: No tengo tiempo, Voy a comer afuera, Ando corto de plata, Quiero darme un gusto (Momento FUN), Tengo comida en casa, Cambió mi entrenamiento. El motor propone, muestra el efecto en el día y **el usuario siempre confirma** |
| Momento FUN | Pizza, hamburguesa, completo, sushi, asado, helado, chocolate, postres o propio. Nunca «comida trampa», sin culpa ni premio, sin ayunos, ejercicio ni restricción compensatoria. Si se pasa de la referencia: información neutra |
| Despensa y sobras | Persistentes en PostgreSQL (cantidad, unidad, fecha, vencimiento opcional, estado, ubicación). Sin descuentos automáticos. Sobras con fecha de preparación y plazo de referencia FSIS; fuera de plazo no se proponen |
| Cocina con lo que tienes | Recetas con lo que hay, lo que falta, cantidades, tiempo, dificultad, nutrición y compatibilidad; ordenar; agregar lo que falta a la lista. Nunca propone vencidos |
| Meal prep | Días de cocina, tiempo, n.º de preparaciones, equipo, congelación; tareas consolidadas, qué preparación se usa cada día, conservación; **PDF imprimible**. Sin Gemini |
| Presupuesto | CLP diario, semanal o mensual; prioriza legumbres, reutilización, despensa y menos desperdicio; nunca sacrifica alergias ni restricciones; explica si no alcanza |
| Precios | **Solo los que ingresa el usuario** (alimento, precio, unidad, peso, fecha, fuente, tienda, región, tipo). Sin APIs ni scraping. Sin precio: categoría relativa marcada como estimación y **nunca un total exacto** |
| Compras inteligentes | Necesario / en despensa / falta comprar; marcar, precio, editar, agregar a mano, **pasar lo comprado a la despensa**; se respetan cambios manuales; peso comestible ≠ comercial; sin envases inventados. Botón «Aprovechar mejor mis compras» |
| Cambió mi entrenamiento | Editar tipo, duración, intensidad, hora o descanso; reutiliza el motor deportivo; muestra el efecto; no cuenta dos veces; no cambia el historial; nunca ejercicio como castigo |
| Recetas | **129** (≥120 pedidas) sin duplicados ni relleno, todas con alimentos del catálogo |
| Seguridad alimentaria | Temperaturas, refrigeración, congelación, descongelación, sobras y recalentado con fuentes FSIS/OMS citadas en app y PDF; texto + ícono (no solo color); crudo estimado ±20 % |
| PDF | 4 formatos rediseñados + **modo compacto (D)** + **PDF de meal prep** |
| Correcciones UI de C2 | Encabezados, barra inferior y botón del asistente con teclado abierto, safe areas, modales, hora de 24 h, contraste, selector con catálogo completo, reparto energético, límites de porción, repetición en el día, kcal enteras y coherentes |
| Asistente | Las 9 frases de vida real se resuelven **sin IA** y abren el flujo que confirma |
| Pruebas | **371/371** unitarias en PG16 y PG17 · **95/95** E2E en PG16 y en PG17 (91 anteriores + 4 nuevas) |
| Costo IA de C3 | **0 tokens** |

## 2. Correcciones de C2 (verificadas en el navegador antes de cambiar)

- **Encabezados** fijos ya no tapan contenido; los paneles «Revisa el cambio» quedan sobre la barra y el botón del
  asistente (`z-[60]`), con `safe-area-inset` arriba y abajo (probado con iPhone 15 Pro en Playwright; en Android se usan las mismas variables CSS, sin probar en un equipo real).
- **Teclado:** con un campo de texto enfocado y la ventana reducida <75 %, se ocultan la barra y el botón flotante.
- **Hora de 24 h:** `TimeInput24` reemplaza todos los `type="time"` (el control nativo mostraba AM/PM según el
  sistema).
- **Contraste:** verde de texto `#3f6b0a`, gris secundario `#575c55`, rojo `#b91c1c` (≥ 4,5:1 sobre blanco).
- **Selector de ingredientes** del generador: búsqueda en el catálogo completo de PostgreSQL (antes, lista corta).
- **Reparto energético:** proporción por comida editable por el usuario; si no la define, se usa la del perfil sin
  repartos rígidos sin fundamento.
- **Límites de porción** (tope por ingrediente; si se alcanza, se avisa), **sin repetir** el mismo plato en el día,
  **kcal enteras** y la suma del día coincide con sus comidas.
- **Desborde horizontal** del selector de comidas en pantallas angostas (encontrado por la prueba E2E): corregido.

## 3. Persistencia (migración `018_real_life.sql`)

| Tabla | Contenido |
|---|---|
| `app.pantry_item` | alimento (catálogo o texto), cantidad, unidad, fecha de ingreso, vencimiento opcional, estado (disponible/por acabarse/agotado), ubicación, versión |
| `app.leftover` | receta o texto, fecha de preparación, cantidad, guardado (refrigerado/congelado), fechas de referencia calculadas, versión |
| `app.food_price` | precio propio en CLP entero, unidad, peso, fecha, fuente (propia/boleta/fuente con referencia), tienda, región, tipo |
| `app.food_budget` | monto CLP y período (día/semana/mes), versión |
| `app.meal_prep` | sesión de meal prep guardada (opciones y resultado), idempotente |
| `app.shopping_item` (+) | `buy_text`, `price_clp`, `transferred_at` |

Todas con RLS **forzada** (`own_rows` por `app.current_user_id()`), permisos mínimos a `eat4fun_app`, cascada al
borrar la cuenta, claves de idempotencia y control de versión (409 si cambió). Solo crea tablas y columnas nuevas; no
toca filas existentes ni el diario. Procedimiento: `docs/operacion/respaldos.md` §6 quater.

## 4. API (sesión; escribir exige acceso vigente, consentimiento de datos de salud y mismo origen)

| Ruta | Métodos | Nota |
|---|---|---|
| `/api/pantry` · `/api/pantry/[id]` | GET, POST · PATCH, DELETE | idempotente; versión (409) |
| `/api/leftovers` · `/api/leftovers/[id]` | POST · PATCH, DELETE | devuelve plazo de referencia |
| `/api/prices` · `/api/prices/[id]` | GET, POST · DELETE | CLP entero; «fuente» exige referencia |
| `/api/budget` | PUT | `null` borra el presupuesto |
| `/api/kitchen` | POST | solo lectura: cocina con lo que tienes |
| `/api/eat-out` | POST | texto del menú → catálogo local; lo no reconocido se lista |
| `/api/meal-prep` · `/api/meal-prep/pdf` | GET, POST · GET | vista previa sin escribir; guardar idempotente; PDF con límite de uso |
| `/api/shopping/transfer` | POST | pasa lo comprado a la despensa, una sola vez |
| `/api/plans/[id]` (ops nuevas) | PATCH | `swap_meals`, `fun`, `eat_out`, `training`, `regenerate` con opciones; nada se aplica sin confirmación; no toca comidas ya registradas (409) |
| `/api/plans/meal` | GET | filtros `activo` (minutos) y `llevar` |
| `/api/plans/[id]/pdf` | GET | formato `d` (compacto) |

El asistente nunca escribe: devuelve botones que llevan a la pantalla que muestra el efecto y pide confirmar.

## 5. Algoritmos (todos deterministas, en el servidor, sin IA)

- **Sin tiempo:** filtra por minutos activos (no cocinar, 5, 10, 15, 30) o «para llevar» y cambia solo las comidas
  elegidas; las registradas no se tocan.
- **Afuera:** lugar (restaurante, comida rápida, asado, familiar, celebración, delivery, casino, otro). Con texto del
  menú, busca cada plato en el catálogo local; sin texto, usa estimaciones genéricas **marcadas como estimación**. No
  inventa datos de restaurantes ni garantiza alérgenos. No propone saltarse comidas.
- **Momento FUN:** reemplaza la comida elegida por una receta FUN de porción normal; recalcula el día y, si queda
  sobre la referencia, lo dice sin pedir compensar. Mantiene alergias y restricciones médicas.
- **Presupuesto:** puntaje de receta = ajuste nutricional − costo relativo + bonos por despensa y reutilización de
  ingredientes en la semana; con precios propios se usa el precio; si no alcanza, explica cuánto falta y qué se priorizó.
- **Cocina con lo que tienes:** cobertura de ingredientes (en gramos comestibles) con lo disponible y no vencido;
  ordena por cobertura, tiempo o proteína.
- **Meal prep:** agrupa las recetas `lotes` de la minuta por día de cocina, consolida tareas (cocción de legumbres,
  cereales, proteínas, verduras), asigna cada preparación a los días que la usan respetando el plazo de 3 días en
  refrigerador; lo que va más allá se marca para congelar.
- **Entrenamiento:** reutiliza `sports.ts`; reemplaza (no suma) el entrenamiento del día para no contar dos veces.

## 6. Recetas (`db/catalog/recetas-minuta.json`, versión 2026-12-13-c3)

129 recetas: almuerzo 65, cena 52, once 33, desayuno 25, colación 21 (una receta puede servir a varias comidas).
Etiquetas derivadas: pocos ingredientes 77, rápidas 66, económicas 62, chilenas 58, deportistas 42, sin lactosa 36,
once 34, veganas 30, FUN 12; 60 para llevar, 38 para cocinar en lotes, 88 con nota de seguridad. Criterios y fuentes en
`db/catalog/FUENTES.md` §4 b. Sin duplicados (el script falla si se repite un id o un nombre).

## 7. PDF (`src/server/plan-pdf.ts`)

- Logo para fondo blanco, verde eat4fun en barras y encabezados, texto verde oscuro con contraste suficiente,
  encabezado repetido desde la página 2, pie con número de página, aviso «no es una prescripción».
- A detallado: un día sigue en la misma página si cabe; las dos últimas comidas de un día no se separan; no quedan
  páginas con una sola comida (semana: 9 págs.; con compras: 11).
- B refrigerador: letra más grande según cuántos ítems hay (1 página).
- C supermercado: «crudo estimado ±20 %», lo que ya está en la despensa y lo que falta comprar.
- **D compacto** (nuevo, A4 vertical, semana en 3 págs.). El detallado se mantiene.
- **E meal prep** (nuevo): tareas por día de cocina, uso por día y conservación con temperaturas y fuentes.
- Todos re-renderizados y revisados página por página (color y blanco y negro).

## 8. Rendimiento (este contenedor)

| Operación | PG16 | PG17 (con E2E en paralelo) |
|---|---|---|
| Meal prep (vista previa) | 3–7 ms | 9 ms |
| PDF A detallado (9 págs.) | 2,9–3,0 s · 118 KB | 7,6 s |
| PDF A con compras (11 págs.) | 3,0–3,3 s · 126 KB | 5,3 s |
| PDF D compacto | 0,30–0,35 s · 91 KB | 0,41 s |
| PDF B refrigerador | 1,0–1,1 s · 80 KB | 1,4 s |
| PDF C supermercado | 0,30 s · 84 KB | 0,58 s |
| PDF meal prep | 0,19 s · 81 KB | 0,30 s |

El PDF A subió de ~2,4 s a ~3 s por la paginación con estimación de altura. Aceptable para una descarga ocasional
(límite 12/min); el compacto es 10 veces más rápido. Mejora posible: Inter TTF con subconjunto.

## 9. Costo

Gemini: **0 tokens** en todos los flujos de C3 (vida real, FUN, despensa, sobras, cocina, meal prep, presupuesto,
compras y las 9 frases del asistente). Sin servicios ni dependencias nuevas. Gemini real **no** se probó en C3.

## 10. Datos y privacidad

- Exportación `eat4fun-exportacion-v5`: agrega despensa, sobras, precios propios, presupuesto, meal prep y los campos
  nuevos de compras. Borrar la cuenta borra todo en cascada.
- Los logs técnicos no incluyen alimentos, precios ni registros (solo tiempos de medición en pruebas).
- Escrituras: solo mismo origen, validadas en el servidor (tipos, rangos, CLP entero, fechas, unidades, largo de texto).

## 11. Pruebas

- Unitarias: **371/371** en PG16 y PG17 (C3 agrega 23 del motor, 12 del asistente y 19 contra PostgreSQL). No se
  eliminaron pruebas; las que esperaban «exportacion-v4» ahora esperan «v5».
- E2E: `tests/e2e/c3.spec.ts` (4 pruebas) recorre la aceptación completa sin IA: minuta semanal → despensa → sobra →
  lista de compras con despensa, precio y pasar a la despensa → meal prep y PDF → sin tiempo → pizza el sábado (FUN)
  con confirmación → afuera → presupuesto y precio → cocina con lo que tienes → cambió mi entrenamiento → diario
  intacto → asistente. Además: PDF compacto y exportación v5; aislamiento entre cuentas y origen ajeno (403); móvil
  (hoja de confirmación y encabezado visibles, hora de 24 h). **95/95 en PG16 y en PG17.**
- Nota: `access.test.ts` falló una vez en la base de desarrollo PG16 con 658 cuentas acumuladas por las pruebas E2E,
  porque el panel de cuentas lista solo las 500 más recientes. En una base nueva pasa (371/371). Ver riesgos.
- Las pruebas encontraron y se corrigieron: desborde horizontal del selector de comidas, sobra duplicada sin plazo,
  disponibilidad de compras contando alimentos parecidos, primera página casi vacía del PDF A.

## 12. Riesgos y pendientes

- El panel de cuentas (`/ajustes/cuentas`) muestra solo las 500 más recientes (desde PR 6); con más cuentas hará falta
  búsqueda o paginación (no es parte de C3).
- Guardar meal prep queda desactivado mientras se recalcula la vista previa (la prueba E2E mostró una carrera).
- Recetas, tiempos, costos relativos y estimaciones de «comer afuera» sin revisión de nutricionista.
- Rendimientos crudo/cocido estimados (±20 %); sin tabla con licencia.
- Seguridad alimentaria basada en FSIS/OMS; no hay referencia chilena (ISP/MINSAL) incorporada todavía.
- Precios: solo del usuario; sin ellos, el costo es relativo y no se da total exacto.
- Alérgenos: clasificación propia conservadora; no se garantizan trazas ni contaminación cruzada.
- PDF A ~3 s.
- Antes de desplegar: respaldo verificado y migraciones 015–018, más la verificación del servidor pendiente desde A.

## 13. Entregables

En la carpeta del proyecto `eat4fun-fase-c3/`: este informe (`EAT4FUN_FASE_C3_INFORME.md`), `ejemplos-pdf/` (A, A con
compras, A B/N sin kcal, B color y B/N, C color y B/N, D compacto color y B/N sin kcal, E meal prep; cuenta de prueba,
sin datos reales) y `capturas/` (Modo vida real, despensa, sobras, compras inteligentes, meal prep, FUN, sin tiempo,
afuera, presupuesto, cocina con lo que tienes, entrenamiento, asistente y hoja de confirmación en móvil).
