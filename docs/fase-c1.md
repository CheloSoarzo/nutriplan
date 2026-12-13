# EAT4FUN — Fase C, bloque C1: catálogo y preferencias

**Versión:** 0.9.0-c1 (la 0.9.0 queda para cuando C2, C3 y C4 estén hechos) · **Fecha:** 13/12/2026
**Rama:** `claude/project-thread-rnp1ff` · **PR:** #9 (borrador) · **Estado:** no desplegado, no unido a main.
Sin cobros, sin servicios contratados, sin cambios en el presupuesto de IA. Solo C1: C2, C3 y C4 esperan autorización.

## 1. Resumen

| Tema | Resultado |
|---|---|
| Alimentos importados | **616** en PostgreSQL: **583 de USDA FoodData Central** (SR Legacy 2018, CC0) + **32 recetas chilenas de referencia** + 1 valor de demostración oculto |
| Fuente externa usada | Solo `fdc.nal.usda.gov` (autorizado por Chelo). Sin Open Food Facts (ODbL) ni apps competidoras |
| Búsqueda | Local y determinista, **sin Gemini**: tildes, plural, errores de tipeo, sinónimos chilenos, categorías, favoritos, frecuentes, historial |
| Preferencias | Selector híbrido en el registro y en Perfil, 7 tipos, 4 declaraciones, guardado en PostgreSQL con versión |
| Favoritos | Alimentos favoritos, comidas habituales y «Repetir» comidas de ayer, siempre con confirmación |
| Estilo de vida | Perfil opcional y progresivo (Perfil → Tu rutina) |
| Pruebas | **270/270** unitarias en PostgreSQL 16 y 17 (234 + 36 omitidas sin base) y **86/86** E2E en PostgreSQL 17 |

## 2. Fuentes, licencias y cobertura

Detalle completo en `db/catalog/FUENTES.md`.

- **USDA FoodData Central, SR Legacy (abril 2018).** Licencia CC0 1.0, verificada en fdc.nal.usda.gov el 13/12.
  Cita: *U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, 2019. fdc.nal.usda.gov.*
  Archivo zip sha256 `0fe8ae48…d338ef`. Cada alimento guarda FDC id, NDB, fecha, categoría original, tipo de dato,
  licencia y nombre original en inglés. Se eligieron genéricos, no productos de marca de EE. UU.
- **Recetas de referencia eat4fun (32).** Ingredientes del catálogo con gramos, porción, rendimiento y supuestos
  escritos. Se muestran como «valor aproximado».
- **Alérgenos.** USDA no los informa. Clasificación propia y conservadora (contiene / puede contener / información
  incompleta), sin revisión profesional.

Cobertura por categoría (alimentos visibles):

| Categoría | Total | USDA | Recetas |
|---|---|---|---|
| Carnes | 88 | 88 | 0 |
| Verduras | 87 | 87 | 0 |
| Frutas | 50 | 50 | 0 |
| Condimentos | 49 | 47 | 2 |
| Lácteos | 45 | 45 | 0 |
| Cereales | 43 | 43 | 0 |
| Otros (aceites, dulces…) | 42 | 42 | 0 |
| Pescados y mariscos | 41 | 41 | 0 |
| Panes | 37 | 34 | 3 |
| Preparaciones habituales | 34 | 7 | 27 |
| Bebidas | 32 | 32 | 0 |
| Legumbres | 30 | 30 | 0 |
| Frutos secos | 20 | 20 | 0 |
| Huevos | 9 | 9 | 0 |
| Semillas | 8 | 8 | 0 |

Estado: 191 crudos, 127 cocidos, 266 procesados y 32 preparaciones. Valores desconocidos (quedan `null`, no 0):
azúcares 61, fibra 11, grasas saturadas 2, sodio 1. Todos los alimentos visibles tienen energía y macronutrientes.
62 líquidos con densidad de USDA. 123 alimentos sin porción casera (se registran en gramos).

**Brechas (no se inventaron):** quesillo, merluza, congrio, reineta, merkén, longaniza, chorizo chileno, porotos
granados, lúcuma y chirimoya. Para esos falta una fuente chilena verificable. Mientras tanto se pueden crear como
alimento propio con la etiqueta.

## 3. Cambios de arquitectura

- **Catálogo en PostgreSQL** (`app.food`, migración 015). Se arma con `scripts/catalog-build.mjs` desde el JSON de
  USDA más los archivos curados de `db/catalog/` y se importa con `scripts/catalog-import.mjs`, de forma
  incremental por hash: inserta lo nuevo, actualiza lo cambiado y desactiva lo que ya no viene, sin borrar. Las
  importaciones quedan registradas en `app.catalog_import`. La reimportación probada dio 0 nuevos, 44 actualizados
  y 572 sin cambios. `db:migrate` lo corre al final.
- **Lectura** (`src/server/catalog.ts`): caché en memoria de 10 minutos. Si no hay base, como en desarrollo sin
  Docker, se lee el mismo archivo. En uso normal no hay consultas externas.
- **Energía declarada** por la fuente cuando existe. Atwater 4/4/9 queda solo como referencia. ml→g con densidad.
  Esto cambia algunos totales: 100 g de arroz cocido ahora suman 130 kcal (USDA) en vez de 126,3 (4/4/9).
- **Índice liviano para el teléfono** (`src/lib/catalog-index.generated.ts`, unos 78 KB): nombres, sinónimos,
  categorías y alérgenos para el motor de restricciones, el selector y el lector de texto. No lleva nutrientes; esos
  los entrega el servidor (`/api/foods?refs=`).
- **Motor de restricciones** (`src/core/restrictions.ts`): ahora cubre los 616 alimentos y las preferencias
  estructuradas.
  - La alergia es estricta: bloquea lo que contiene y lo que puede contener.
  - La intolerancia y «no consumo» bloquean lo que contiene.
  - «No me gusta» es blando: solo evita proponerlo.
  - Se agregaron patrones: vegetariano, vegano, pescetariano, sin carne roja, sin cerdo y sin alcohol.
  - Una receta se bloquea si un ingrediente está bloqueado.
  - Con alergias, lo elaborado de información incompleta muestra «revisa la etiqueta».
  - Una alergia nunca queda como favorito.
- **Preferencias** (`app.food_preference` + `app.preference_version`, migración 016): se reemplaza la lista completa
  en una transacción con bloqueo de fila. Si la versión es vieja, responde 409 con lo guardado. Las reglas del plan
  en el servidor (`loadPlanContext`) y en el teléfono combinan el perfil con las preferencias. El texto libre
  anterior se mantiene (compatibilidad).
- **Favoritos** (`app.favorite`): una comida habitual guarda solo referencias y cantidades. Los valores se calculan
  al registrar. Repetir la misma acción no duplica.
- **Historial de búsqueda** (`app.food_search`): se guardan las 30 más recientes por persona.
- **Estilo de vida:** clave `lifestyle` en `app.user_state`. El servidor la sanea y no exige consentimiento, porque
  no son datos clínicos.
- **Texto libre** (`src/adapters/ai.ts`): además de las palabras clave antiguas, reconoce nombres y sinónimos del
  catálogo con un umbral alto. No parte platos con «con» («mote con huesillos»). Lo no reconocido sigue «sin datos».
- **Asistente:** «te quedan» usa la cifra del servidor.

## 4. Inventario de endpoints nuevos o cambiados

| Endpoint | Método | Qué hace | Requisitos |
|---|---|---|---|
| `/api/foods?q=&categoria=` | GET | Búsqueda local + favoritos, frecuentes y búsquedas recientes (sin texto) | Sesión + consentimiento |
| `/api/foods?refs=` | GET | Fichas por referencia (catálogo o propios) | Sesión + consentimiento |
| `/api/foods` `{busqueda, ref}` | POST | Guarda la búsqueda en el historial | Escritura + acceso + consentimiento |
| `/api/foods?historial=1` | DELETE | Borra el historial | Escritura + consentimiento |
| `/api/preferences` | GET | Preferencias y versión | Sesión |
| `/api/preferences` `{items, version}` | PUT | Reemplaza la lista (422 contradicciones o datos inválidos, 409 versión vieja) | Escritura + acceso + consentimiento |
| `/api/favorites` | GET / POST / DELETE `?ref=` | Listar, agregar (idempotente) y quitar un alimento favorito | GET: sesión. Resto: escritura (+ acceso) + consentimiento |
| `/api/favorites/:id` | GET / PATCH `{version}` / DELETE | Ver, editar con versión y quitar | Igual |
| `/api/state` (`lifestyle`) | PATCH | Estilo de vida saneado | Escritura + acceso |
| `/api/account/export` | GET | Formato `eat4fun-exportacion-v3` con preferencias, favoritos y búsquedas | Sesión |

Pantallas nuevas: `/ajustes/preferencias`, `/ajustes/estilo-de-vida` y `/registro/favoritos` («Lo de siempre»).
Cambiaron el paso «¿Cómo comes?» del registro y la confirmación de comidas (`/registro/resultado`, que ahora acepta
`?favorito=` y `?copiar=`, muestra la estrella de favorito y el aviso de restricción).

## 5. Esquema y migraciones

- `015_food_catalog.sql`: `app.food` con id permanente, nombre, nombre de la fuente, sinónimos, categoría,
  subcategoría, estado, base g/ml, densidad, nutrientes por 100, origen de la energía, Atwater, porciones,
  ingredientes, rendimiento, supuestos, alérgenos, fuente (FDC id, fecha, licencia), nivel de verificación,
  `planning_ok`, oculto, activo, hash y versión. Restricciones `check`, índice único por FDC id y solo lectura para
  la app. También agrega `app.catalog_import`.
- `016_food_preferences.sql`: `app.food_preference`, `app.preference_version`, `app.favorite` y `app.food_search`, con
  RLS forzada, `on delete cascade` desde la cuenta y permisos para `eat4fun_app`.
- Probadas en PostgreSQL 16 y 17 con dueño sin superusuario. No modifican ni borran filas existentes. Antes de
  aplicarlas en producción hace falta un respaldo verificado (`docs/operacion/respaldos.md` §6 bis).

## 6. Pruebas

| Suite | Resultado |
|---|---|
| Unitarias sin base | 234 aprobadas, 36 omitidas (requieren PostgreSQL) |
| Unitarias con PostgreSQL 16 | **270/270** |
| Unitarias con PostgreSQL 17 | **270/270** |
| Navegador (Playwright, iPhone 15 Pro, PostgreSQL 17) | **86/86** (79 anteriores + 7 nuevas) |
| `tsc` y `next build` | Sin errores |

Pruebas nuevas, que ninguna prueba anterior quitó:

- `src/core/catalog-c1.test.ts` (23 pruebas):
  - El catálogo tiene 500 o más alimentos, sin duplicados.
  - Trazabilidad: FDC id, licencia y fecha.
  - Lo desconocido queda null, también en las recetas.
  - Energía declarada frente a Atwater, con el caso del alcohol.
  - Densidad de los líquidos.
  - Crudo, cocido y procesado.
  - Las recetas usan ingredientes existentes.
  - Alérgenos de las recetas.
  - Buscador: quesillo no lleva a huesillo, posta negra y errores de tipeo.
  - Lector de texto con el catálogo completo.
  - Alergia estricta, intolerancia, «no me gusta» blando, alergia frente a favorito, patrones y avisos de
    información incompleta.
  - Estilo de vida.
- `src/server/c1.test.ts` (6): validación de preferencias (datos inventados, contradicciones, normalización) y de
  favoritos (referencias, cantidades, sin nutrientes del navegador).
- `src/server/c1.db.test.ts` (8, PostgreSQL):
  - Catálogo en la base con reimportación incremental.
  - La app no puede escribir el catálogo.
  - Versión y aislamiento de preferencias.
  - Concurrencia: dos guardados simultáneos dan uno ganador y un conflicto.
  - Las preferencias llegan a las reglas del servidor.
  - Favoritos idempotentes, con versión y aislados entre cuentas.
  - Historial limitado a 30, aislado y búsqueda con error de tipeo sin IA.
  - Exportación v3 y borrado en cascada.
- `tests/e2e/c1.spec.ts` (7):
  - Selector en Perfil.
  - El servidor rechaza contradicciones y versiones viejas.
  - Registrar algo restringido muestra el aviso y se permite.
  - Buscador con categorías, sinónimos y favoritos.
  - Comida habitual: guardar, repetir con doble toque sin duplicar y copiar la comida de ayer.
  - Estilo de vida.
  - El selector del registro guarda las preferencias recién después del consentimiento.

Pruebas anteriores ajustadas, con motivo:

- `ai.test.ts`, `diario.spec.ts` y `restrictions.test.ts`/`screens.spec.ts`:
  - Nombres nuevos del catálogo: «Brócoli cocido», «Huevo de gallina», «Salmón del Atlántico de cultivo al horno».
  - Energía declarada por USDA: arroz 130 kcal/100 g en vez de 126,3.
  - El kiwi ya está en el catálogo, así que el ejemplo de término no reconocido pasó a «lúcuma».
- El texto libre del registro quedó detrás de «Prefiero escribirlo en texto libre».
- Ninguna prueba se eliminó.

Capturas (en `capturas/`): `01-selector-perfil`, `02-aviso-restriccion`, `03-buscador-categorias`,
`04-lo-de-siempre`, `05-rutina` y `06-onboarding-selector`.

## 7. Costos

- Búsqueda, lector de texto y restricciones: **sin IA**, así que el costo de Gemini no cambia.
- Catálogo en la base: unos 0,8 MB (`app.food`). El índice del teléfono suma unos 78 KB a la app.
- Sin servicios nuevos ni pagos.

## 8. Riesgos y limitaciones

1. **Alérgenos sin revisión profesional.** La clasificación es propia y conservadora. No garantiza ausencia de
   trazas ni de contaminación cruzada (la app lo dice).
2. **Recetas aproximadas.** Las porciones y los supuestos (horneado, fritura) varían por casa y local.
3. **USDA SR Legacy es de EE. UU. (2018).** Los alimentos chilenos procesados (pan, embutidos, lácteos) pueden
   diferir. Los cortes de vacuno no son equivalentes exactos. Faltan alimentos chilenos (ver brechas).
4. **Las porciones caseras vienen de USDA** (p. ej. «1 unidad mediana» de huevo = 44 g). Antes la app suponía
   55 g. Los registros de texto como «dos huevos» suman menos que antes.
5. **Cambio de totales por la energía declarada.** Lo ya registrado no cambia (el diario guarda su copia), pero las
   comidas nuevas pueden diferir unas pocas kcal de las del plan antiguo.
6. El valor de demostración `gel` sigue oculto, sin fuente verificada.
7. **Gemini real no se verificó** con C1. Los cambios del asistente se probaron con el proveedor simulado.
8. **Producción no verificada:** sigue pendiente la revisión de solo lectura del servidor (roles, permisos,
   respaldo) antes de desplegar A, B y C1.
9. El estilo de vida todavía no cambia el plan. Se guarda para C2 (planificación).

## 9. Próximo paso

Detenido al terminar C1. Para seguir, Chelo debe autorizar **C2 (planificación y PDF)**. Antes de desplegar
cualquier fase sigue pendiente: revisión de solo lectura del servidor, respaldo verificado y la decisión de la copia
externa.
