# EAT4FUN — Fase C, bloque C2: planificación nutricional y minutas imprimibles

**Versión:** 0.9.0-c2 · **Fecha:** 13/12/2026 · **Rama:** `claude/project-thread-rnp1ff` · **PR:** #9 (borrador)
**Estado:** no desplegado, no unido a main. Sin cobros, sin servicios contratados, sin cambios en el presupuesto de IA.
Solo C2: C3 y C4 esperan autorización.

## 1. Resumen

| Tema | Resultado |
|---|---|
| Motor de minutas | Determinista, **sin Gemini**, en el servidor: día, semana, 15 días y mes (4 semanas). Misma entrada y semilla → misma minuta |
| Recetas | **65** recetas chilenas simples (`db/catalog/recetas-minuta.json`), solo con alimentos del catálogo |
| Comidas | 3 (D/A/C), D/A/Once, 4 y 5 comidas u horario propio; nunca se fuerzan 5; no se proponen ayunos |
| Edición | Cambiar plato, «más rápida», ingrediente (equivalencias), porción, hora, bloquear, regenerar día o todo, restaurar versión. Siempre con vista previa del efecto y confirmación |
| Persistencia | Migración 017: minutas con versiones inmutables, idempotencia, control de concurrencia (409), RLS forzada |
| «Me la comí tal cual» | Muestra ingredientes, permite ajustar, confirma y registra. No duplica (409). Lo planificado no cuenta como consumido |
| PDF | A detallado (A4 vertical), B refrigerador (A4 horizontal), C supermercado; color o blanco y negro; ocultar nombre, kcal, macros, horas; equivalencias, compras, QR opcional. Privados (`private, no-store`) |
| Lista de compras | Persistente, por sección del supermercado, cantidades crudas estimadas y unidades; marcar, editar, «ya lo tengo», agregar a mano. Lo editado no se borra en silencio |
| Asistente | Pedidos de minuta resueltos sin IA (0 tokens) con botones que llevan a la pantalla que confirma |
| Correcciones C1 | Alergia con información incompleta = no recomendable; gel fuera; porciones EE. UU. revisadas; peso propio de la unidad; peso comestible/crudo/cocido explícito; brechas chilenas priorizadas |
| Pruebas | **317/317** unitarias en PostgreSQL 16 y 17 (269 + 48 contra la base) · **91/91** E2E en PostgreSQL 16 y en 17 |
| Costo IA de C2 | **0 tokens**: generar, cambiar, PDF y nutrientes no usan IA |

## 2. Correcciones pedidas sobre C1

- **Alergias con información incompleta:** `isRecommendable()` (en `src/core/restrictions.ts`) excluye de minutas,
  alternativas y equivalencias todo alimento bloqueado o con advertencia (p. ej. elaborado sin ficha completa de
  alérgenos). Registrarlo se permite, con el aviso. Una alergia nunca es preferencia blanda.
- **Gel de demostración:** fuera de recomendaciones, compras, recetas, alimentación durante el ejercicio y del
  reconocedor de texto. Lo ya registrado se conserva. Durante el ejercicio solo se propone bebida isotónica y se dice
  cuántos gramos de carbohidrato faltan, para cubrir con alimentos ya probados entrenando.
- **Porciones de EE. UU.:** se quitaron lata, bistec, sobre, barra, envase, sándwich y unidades de más de 400 g.
  Se corrigió el tempeh, que quedaba en ml.
- **Peso real de la unidad:** en el registro, «¿Tu marraqueta pesa distinto? Ajustar peso» guarda el peso para esa
  persona (`app.food_unit`, `/api/foods/units`). Se usa en registro, minuta y compras. El aviso aparece solo cuando
  el servidor confirma.
- **Peso comestible, bruto, crudo y cocido:** cada ingrediente dice qué peso es («peso comestible crudo (sin
  cáscara, hueso ni desechos)», «peso cocido»). USDA no trae peso bruto ni desecho: no se calcula (no se inventa).
  La lista de compras convierte cocido → crudo con la proporción de nutrientes USDA y lo marca «estimado».
- **Alimentos chilenos faltantes:** lista priorizada con fuentes posibles en `db/catalog/FUENTES.md` §4 (quesillo,
  merluza, porotos granados, reineta, longaniza/chorizo, congrio, lúcuma, merkén). La chirimoya sí está. Ninguna
  fuente nueva se usó: todas dicen «licencia por verificar, requiere autorización».

## 3. Motor de planificación (`src/core/planner.ts`)

Funciones puras, sin base ni red. El servidor (`src/server/plans.ts`) arma la entrada con el perfil guardado,
preferencias, rutina, entrenamientos, objetivos del día e historial de 7 días, y valida todo lo que llega.

1. **Momentos del día:** los elegidos (o la rutina). Con entrenamiento se agrega recuperación si no hay comida a
   menos de 75 min, y alimentación «durante» para resistencia ≥ 90 min.
2. **Objetivo por comida:** reparto fijo del objetivo diario (desayuno 25 %, almuerzo 35 %, etc., normalizado).
3. **Candidatos:** recetas del momento cuyos ingredientes son todos recomendables, con el equipo disponible y dentro
   del tiempo de cocina («no cocino» = ≤ 10 min activos, sin horno, cocina ni air fryer).
4. **Puntaje:** gustos (+), «no me gusta» (−), ingredientes a usar (+), presupuesto, variedad (ventana de 1, 3 o 7
   días según «poca/media/mucha»), misma proteína seguida (−), comida para llevar en turnos o trabajo presencial,
   cocina por lotes, recetas fáciles si la experiencia es básica, proteína después de entrenar. Desempate con
   generador pseudoaleatorio con semilla guardada en la minuta: misma semilla, misma minuta (reproducible); una
   minuta nueva usa otra semilla para variar.
5. **Ajuste de porciones:** factor por comida 0,75–1,35 para acercar el día al objetivo; huevos, frutas y panes se
   redondean a ½ unidad. Bloqueadas y «durante» no se escalan. Hasta 14 intentos por día.
6. **Tolerancias** (día): energía ± 10 %, proteína 90–135 %, carbohidratos y grasas ± 20 %. Si un día no entra, se
   guarda con estado «aviso» y el motivo, no se fuerza.
7. **Si no se puede generar** (p. ej. un momento sin recetas compatibles), no hay minuta falsa: 422 con la lista de
   problemas, que la pantalla muestra.

Bloqueos por salud o perfil incompleto se mantienen: sin plan automático, la pantalla lo explica.

## 4. Persistencia (migración `017_meal_plans.sql`)

| Tabla | Contenido |
|---|---|
| `app.meal_plan` | período, inicio/fin (≤ 34 días), versión vigente, estado (activa/archivada), clave de idempotencia |
| `app.meal_plan_version` | instantánea completa por versión: días, comidas, ítems con nutrientes, entradas, totales, versión de catálogo y de recetas, motivo, clave de operación. La app solo puede **leer e insertar** (versiones inmutables) |
| `app.shopping_item` | lista de compras: necesario, unidades, texto, marcado, «ya lo tengo», manual, huérfano, versión |
| `app.food_unit` | peso propio de una unidad habitual por persona |

RLS forzada (`own_rows`) en todas; borrar la cuenta borra en cascada. Cambiar el catálogo no cambia minutas pasadas:
cada versión guarda su copia de nutrientes. Exportación v4 incluye minutas con versiones, lista y unidades propias.

## 5. API (todas exigen sesión; escribir exige acceso vigente, consentimiento de datos de salud y mismo origen)

| Ruta | Uso |
|---|---|
| `GET /api/plans` · `?desde&hasta` | listar minutas · días guardados (≤ 62 días) |
| `POST /api/plans` | generar (201; 200 si la clave ya existía). Límite 12/min |
| `GET /api/plans/[id]` · `?version=n` | ver minuta y sus versiones |
| `PATCH /api/plans/[id]` | operación con `baseVersion`, `opKey` y `preview` (vista previa sin guardar). 409 si otra versión ganó |
| `DELETE /api/plans/[id]` | archivar (no borra) |
| `GET /api/plans/[id]/pdf` | PDF A/B/C con opciones; `Cache-Control: private, no-store` |
| `GET /api/plans/meal?ref` | alternativas de plato y de ingrediente con su efecto |
| `GET/POST /api/shopping` · `PATCH/DELETE /api/shopping/[id]` | lista de compras (borrar solo lo manual o huérfano) |
| `PUT/DELETE /api/foods/units` | peso propio de una unidad |

## 6. Recetas (`db/catalog/recetas-minuta.json`, versión 2026-12-13)

65 recetas propias de eat4fun: almuerzo 26, cena 24, once 16, desayuno 15, colación 10 (una receta puede servir a
varios momentos). 55 fáciles y 10 de dificultad media; costo bajo 33, medio 29, alto 3; 31 sin cocinar o con ≤ 10
min activos; 14 veganas. Cada una tiene nombre, ingredientes en gramos comestibles, porciones, tiempo total y activo,
dificultad, equipo, pasos con indicaciones de seguridad (cocción completa de carnes y huevos), costo relativo y si se
puede llevar o cocinar por lotes. Nutrientes siempre calculados con el catálogo. Grupos de equivalencia (almidones,
proteínas, frutas, lácteos, grasas, verduras) con nutriente ancla. Se versiona en el repositorio, no en PostgreSQL:
cada versión de minuta guarda qué versión usó. Falta revisión nutricional profesional.

## 7. Perfiles probados (`src/core/planner.test.ts`, 27 pruebas)

Vegetariano, vegano, sin lactosa, alergias (maní, pescado e información de alérgenos incompleta), poco tiempo / no cocino, turnos, gustos y «no me gusta»,
deportista de resistencia (entrenamiento largo con «durante» y recuperación), experiencia básica, D/A/C y D/A/Once,
bloqueadas que se mantienen, equivalencias, medidas caseras, compras consolidadas, falla explicada y determinismo.

## 8. PDF (`src/server/plan-pdf.ts`)

pdfkit (MIT) con Inter (OFL 1.1), sin IA. Encabezado con logo, «Come. Disfruta. Evoluciona.», período, fecha de
generación, versión y QR opcional (solo lleva a `/plan?minuta=<id>`, que exige iniciar sesión; sin datos de salud).
Pie en cada página: página X de Y, minuta y versión, y «Orientación general, no es una prescripción». Calidad revisada
renderizando cada página a imagen (pdftoppm): sin textos encimados ni cortados. Ejemplos en `ejemplos-pdf/`.

## 9. Asistente (`src/ai/plan-intents.ts`)

«Hazme una minuta para la próxima semana», «Cambia el almuerzo del miércoles», «Descarga mi minuta», «Muéstrame mi
lista de supermercado» se reconocen sin IA y responden con un botón (`kind: "open"`) que abre el generador con período
e inicio ya elegidos, la comida exacta, la descarga o la lista. Allí la persona ve el efecto y confirma; solo el
servidor guarda. El asistente no escribe en la base ni dice que algo quedó guardado. A la IA externa no se envía la
minuta.

## 10. Rendimiento (PostgreSQL 16 y 17 en este contenedor)

| Operación | Tiempo |
|---|---|
| Generar semana | 66–143 ms |
| Generar mes | 56–84 ms |
| Cambiar una comida | 18–37 ms |
| Datos para el PDF | 6–9 ms |
| PDF A detallado (semana, 9 págs.) | 2,2–2,6 s · 132 KB (B/N sin kcal: 1,7–2,0 s · 93 KB) |
| PDF B refrigerador | 0,34–0,41 s · 97 KB (B/N 64 KB) |
| PDF C supermercado | 0,29–0,46 s · 95 KB (B/N 62 KB) |

El PDF A tarda por la incrustación de fuentes OTF en pdfkit; aceptable para una descarga ocasional (límite 12/min).
Mejora posible: convertir Inter a TTF con subconjunto.

## 11. Costo

Gemini: **0 tokens** en generar, cambiar, PDF, compras y pedidos de minuta del asistente. Sin servicios nuevos.
Dependencias nuevas: `pdfkit`, `qrcode` (MIT) y la fuente Inter (OFL). Gemini real **no** se probó en C2.

## 12. Pruebas

- Unitarias: 317/317 en PG16 y PG17 (C2 agrega 27 del motor, 12 contra PostgreSQL, 8 del asistente). No se
  eliminaron pruebas; tres comprobaban «exportacion-v3» y ahora «v4» porque el formato de exportación creció.
- E2E: 91/91 en PG16 y en PG17. `tests/e2e/c2.spec.ts` recorre el flujo de aceptación completo sin Gemini:
  preferencias → rutina → minuta semanal → revisar → cambiar plato → porción → bloquear y regenerar el día →
  descargar los 3 PDF (y B/N) → marcar compras y agregar a mano → «Me la comí tal cual» → balance actualizado y sin
  duplicado → cerrar sesión (401) → otro dispositivo recupera minuta, 5 versiones, lista y registro. Además:
  aislamiento entre cuentas (404), minuta vegetariana de 5 comidas, falla explicada y asistente.
- La prueba E2E encontró un error real que se corrigió: el panel «Revisa el cambio» quedaba bajo la barra inferior.

## 13. Riesgos y pendientes

- Recetas, equivalencias, tiempos y costos sin revisión de nutricionista; tolerancias a validar profesionalmente.
- Alérgenos: clasificación propia conservadora; no se garantiza ausencia de trazas.
- Brechas de alimentos chilenos hasta autorizar una fuente con licencia.
- Conversión cocido → crudo es estimada; sin peso bruto.
- Límite de uso en memoria (se reinicia al reiniciar el servidor; suficiente con un solo servidor).
- PDF A ~2 s.
- Antes de desplegar: respaldo verificado y migración 017 (ver `docs/operacion/respaldos.md` §6 ter), y la
  verificación del servidor pendiente desde la fase A.

## 14. Entregables

En la carpeta del proyecto `eat4fun-fase-c2/`: este informe (`EAT4FUN_FASE_C2_INFORME.md`), `ejemplos-pdf/` (A
detallado, A blanco y negro sin kcal, B refrigerador en color y B/N, C supermercado en color y B/N; minuta de
ejemplo de una cuenta de prueba, sin datos reales) y `capturas/` (generador, minuta semanal, cambio de plato con vista
previa, equivalencias, descarga, lista de compras, minuta vegetariana de 5 comidas y asistente).
