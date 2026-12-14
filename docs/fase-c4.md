# EAT4FUN — Informe fase C, bloque C4 (0.9.0-c4): Comamos juntos y consolidación

Fecha: 13/12/2026. Rama `claude/project-thread-rnp1ff`, PR 9 (borrador). **No desplegado, no unido a main, sin
cambios en el servidor, sin cobros, sin servicios nuevos, sin subir el presupuesto de IA, precios reales sin tocar.**
Se ejecutó en el orden autorizado C4.1 → C4.2 → C4.3 sin pausas intermedias (pruebas satisfactorias y sin
vulnerabilidades críticas abiertas). Después de C4 queda el congelamiento funcional; la fase D no se empezó.

## 1. Resumen

| Bloque | Resultado |
|---|---|
| C4.1 Arquitectura y privacidad | Grupos de adultos con cuenta propia, invitaciones (correo atado a la identidad, enlace, código), roles, permisos, consentimiento revocable, salir/transferir/quitar/eliminar, auditoría |
| C4.2 Planificación compartida | Minuta del grupo con porciones individuales, propuestas con vista previa y aceptación individual, compras consolidadas, despensa compartida, presupuesto y precios del grupo, meal prep familiar, Momento FUN y vida real compartidos, PDF familiares, 8 pedidos al asistente sin IA |
| C4.3 Consolidación | Modalidades versionadas (sin cobros), tope de IA por grupo, panel de administración con paginación real (10.000 cuentas sintéticas), métricas desde eventos reales, rendimiento, seguridad, pruebas integrales y revisión móvil |

Pruebas: **413 unitarias** (371 anteriores + 42 nuevas) en PostgreSQL 16 y 17 y **98 E2E** (95 + 3 nuevas con
recorridos de 20 pasos con 2 adultos y de 4 adultos) en PostgreSQL 16 y 17. **0 tokens de Gemini.**

## 2. Inventario funcional nuevo

- **/juntos** («Comamos juntos», entrada desde Plan y Ajustes; no se agregó nada a Hoy salvo el aviso de invitación
  pendiente): crear grupo (Pareja hasta 2 o Familia hasta 4, preliminar y gratis), integrantes con solo su nombre
  visible, permisos de compras y despensa (los fija quien administra), entregar administración, quitar, invitar
  (enlace/código mostrado una sola vez, o correo), invitaciones pendientes con revocar, «Mi privacidad» (nombre,
  consentimiento, mostrar mis porciones, usar mis entrenamientos, sumar mis comidas individuales a las compras),
  aviso de inferencia, salir y eliminar (escribiendo el nombre exacto). Acciones delicadas con confirmación en dos
  pasos dentro de la página (sin diálogos del navegador).
- **/juntos/unirse**: enlace (token en el fragmento `#t=`, que no viaja al servidor ni queda en logs y se borra de la
  barra) o código; vista previa sin datos sensibles; nombre visible y consentimiento opcional. Si el enlace se abre
  sin sesión, se recuerda 24 h en ese navegador y Hoy muestra «Tienes una invitación…».
- **/juntos/minuta** y **/juntos/minuta/[id]**: período (día, semana, 15 días, mes), qué comidas se comparten y
  quiénes (por defecto y por día), presupuesto, despensa; vista por día con modo (mismo plato / base común con
  variantes / preparaciones separadas / afuera), participantes, «Tu porción», porciones ajenas solo si están
  autorizadas, total para cocinar en peso comestible con instrucciones, notas de seguridad y advertencia de
  contaminación cruzada; cambios: Cambiar, FUN, Sin tiempo, Afuera, Quiénes, Mi porción, Bloquear, Regenerar día,
  Restaurar versión, Recalcular; cada uno con hoja «Revisa el cambio» antes de guardar; tarjeta Aceptar/Rechazar;
  estado de respuesta de cada persona; descargas PDF; meal prep.
- **/juntos/compras**: lista consolidada (sin contar doble; lo compartido se excluye de la lista personal), lo que hay
  en la despensa del grupo y lo que falta, marcar, precios, agregar, pasar a la despensa, quién hizo el último cambio,
  costo conocido con cobertura de precios y presupuesto semanal/mensual (nunca total exacto si faltan precios).
- **/juntos/despensa**: despensa del grupo separada de la personal, compartir/devolver alimentos, movimientos
  confirmados (uso, descarte) con autor e historial, «¿Qué podemos cocinar?» (`/vida-real/en-casa?grupo=1`).
- **Asistente (sin IA):** «Organiza nuestra alimentación de la próxima semana», «Queremos comer lo mismo, pero
  distintas cantidades», «Haz una lista de compras para los dos», «¿Qué podemos cocinar con lo que tenemos?»,
  «Cambia solamente mi almuerzo», «Queremos comer sushi el viernes», «Organiza nuestro meal prep del domingo»,
  «Descarga nuestra minuta familiar». Solo abren la pantalla correspondiente; no leen datos de otras personas.
- **Administración:** `/ajustes/cuentas` (paginación, búsqueda, filtros por estado, modalidad y fecha, orden, totales
  de cuentas, grupos, integrantes e invitaciones pendientes, uso de IA del mes y costo estimado por cuenta, uso real
  de los últimos 30 días) y `/ajustes/cuentas/comercial` (modalidades, estimación de
  costo de IA por modalidad, edición como versión nueva, historial).
- Uso individual sin grupo: intacto (todas las pruebas de A–C3 siguen pasando).

## 3. Esquema y migraciones

- `019_households.sql`: `app.household` (nombre, propietario, modalidad, capacidad, estado de suscripción preparado,
  versión de configuración), `household_member` (rol, estado, nombre visible, consentimiento, privacidad, permisos;
  una sola membresía activa por persona), `household_invite` (canal, correo en minúsculas, `token_hash`/`code_hash`
  HMAC-SHA256, vence ≤ 15 días, revocada/aceptada), `household_planning_profile` (perfil mínimo para planificar,
  solo con consentimiento), `household_audit`, `commercial_config` (versionada), `product_event`.
- `020_household_planning.sql`: `household_plan`, `household_plan_version` (inmutable; vigente/invalidada),
  `household_plan_portion` (porción de cada persona en tabla aparte), `household_plan_response`,
  `household_shopping_item`, `household_individual_need`, `household_budget`, `pantry_movement`; `household_id` en
  `pantry_item` y `food_price`.
- `021_c4_admin.sql`: lectura de totales para `eat4fun_web`, índices del panel y `set_household_tier`.
- Todas con RLS forzada. Borrar la cuenta borra sus membresías y porciones; si era la única persona, el grupo; si
  administraba, se promueve a la integrante más antigua (nunca grupos sin propietario).

## 4. Endpoints (todos con sesión; escribir exige mismo origen; crear, invitar y aceptar exigen acceso vigente y consentimiento de datos de salud)

| Método | Ruta | Uso |
|---|---|---|
| GET POST DELETE | `/api/household` | ver, crear, eliminar (nombre exacto) |
| PATCH | `/api/household/me` | privacidad y consentimiento propios (revocar invalida propuestas) |
| PATCH DELETE | `/api/household/members/[id]` | permisos / quitar (solo propietario) |
| POST | `/api/household/transfer`, `/leave`, `/tier` | transferir, salir, modalidad |
| POST / DELETE | `/api/household/invites`, `/invites/[id]` | crear / revocar |
| POST | `/api/household/join` | vista previa (`preview: true`) o aceptar |
| GET POST | `/api/household/plans` | listar / generar (idempotente) |
| GET PATCH | `/api/household/plans/[id]` | ver (por versión) / cambio con `preview` y `baseVersion` |
| POST | `/api/household/plans/[id]/respond` | aceptar o rechazar |
| GET | `/api/household/plans/[id]/options`, `/pdf` | opciones compatibles / PDF a–e |
| POST | `/api/household/plans/[id]/meal-prep` | meal prep del grupo |
| GET POST / PATCH DELETE / POST | `/api/household/shopping`, `/[id]`, `/transfer` | compras del grupo |
| GET POST / DELETE / POST / POST | `/api/household/pantry`, `/[id]`, `/[id]/move`, `/share` | despensa del grupo |
| PUT / POST | `/api/household/budget`, `/prices` | presupuesto y precios del grupo |

## 5. Matriz de roles y permisos

| Acción | Propietario | Integrante | Fuera del grupo |
|---|---|---|---|
| Ver integrantes (solo nombre visible, rol, si autorizó) | sí | sí | no (404) |
| Ver peso, objetivos, diario, salud, conversaciones de otra persona | **no** | **no** | no |
| Ver porción de otra persona | solo si ella lo autoriza | ídem | no |
| Invitar / revocar invitaciones / ver invitaciones | sí | no | no |
| Cambiar permisos de compras y despensa | sí | no | no |
| Cambiar privacidad o consentimiento de otra persona | **no** | no | no |
| Cambiar modalidad | sí (no por debajo de las personas activas) | no | no |
| Generar y proponer cambios en la minuta | sí | sí | no |
| Cambiar la porción de otra persona | **no** | **no** | no |
| Llevar la minuta a la minuta personal | solo la propia, al aceptar | ídem | no |
| Editar compras / despensa del grupo | según permiso | según permiso | no |
| Registrar comidas | solo las propias | solo las propias | — |
| Quitar integrante / transferir / eliminar grupo | sí | no | no |
| Salir | tras transferir (o si está sola, elimina el grupo) | sí | — |

## 6. Modelo de amenazas (resumen)

| Amenaza | Control |
|---|---|
| Ver datos de otro grupo cambiando ids | RLS forzada por membresía; servidor valida `household_id` del recurso; 404 sin revelar existencia (E2E y BD) |
| Combinación de políticas permisivas que amplíe el acceso (precisión 1) | Políticas revisadas tabla por tabla; la personal de despensa/precios quedó limitada a `household_id is null` para que quien comparte no conserve acceso tras salir; prueba de quien sale |
| SECURITY DEFINER (precisión 2) | `search_path = app, pg_temp`, validación explícita de membresía/propiedad/consentimiento dentro de cada función, `revoke execute from public`, `grant` solo a `eat4fun_app`; referencias a `public."user"` calificadas (la E2E encontró y se corrigió una sin calificar) |
| Revocación (precisión 3) | Revocar borra al instante el perfil compartido, porciones y necesidades, e invalida la versión vigente que lo usaba; responder a ella da 409; el diario no se toca |
| Invitaciones (precisión 4) | Correo atado a la cuenta de ese correo (403 para otra); token de 32 bytes y código de 10 caracteres sin ambiguos; solo hashes HMAC en la base; un uso, vencen, revocables; 8 intentos / 15 min por persona; token en fragmento `#`, nunca en logs ni en el registro de correos de desarrollo por consola |
| Cambio silencioso en la minuta personal (precisión 5) | Todo cambio del grupo es una versión nueva; la minuta personal solo cambia en `respond` con «aceptada», y no toca comidas ya registradas |
| Fugas por PDF, compras, métricas, asistente (precisión 6) | PDF sin peso, objetivos ni clínica, porciones ajenas solo autorizadas; compras como suma por alimento; necesidades individuales solo sumadas por alimento; métricas con hash y sin salud; el asistente solo abre pantallas. Riesgo residual de inferencia (totales, variantes) explicado en pantalla |
| Carreras | Bloqueos `FOR UPDATE`, versiones (`baseVersion`/`version`) con 409, claves de idempotencia, capacidad bajo candado (3 aceptaciones simultáneas con 2 cupos → entran 2) |
| Fuerza bruta / abuso | Límite de intentos de código, límite de generación de minutas, máximo de invitaciones pendientes |
| Panel de administración | Solo `ADMIN_EMAILS`; muestra estado, grupo y costo de IA, nunca diarios, conversaciones ni salud; `eat4fun_app` no puede leer `account_access` ni `product_event` |

## 7. Motor de porciones del grupo (`src/core/household.ts`)

1. Por comida compartida se toman las personas que participan y que autorizaron su perfil (quien no, queda con su
   comida individual y se avisa sin decir por qué).
2. Se buscan recetas compatibles con **todas** (mismas reglas que la minuta individual: alergias estrictas, lo
   indeterminado bloqueado si hay alergias, tiempo, equipo común). Si hay, «mismo plato».
3. Si no, **base común con variante**: una sola sustitución de ingrediente por persona, solo por equivalentes
   compatibles con ella. Si no, **preparaciones separadas**; si ninguna, «sin opción compatible» y se explica.
4. **Porción de cada persona:** su receta escalada (60–160 %) y ajustada con `fitDay` a la fracción de SU objetivo
   diario para ese momento (no un multiplicador fijo). Ajuste propio 50–150 % que no cambia a nadie más.
5. **Total para cocinar** = suma de porciones, en peso comestible y con estado (crudo/cocido) del catálogo.
6. Los avisos nunca dicen de quién es una restricción; nunca se afirma que cocinar junto elimine la contaminación
   cruzada; los bloqueos por evaluación profesional (enfermedad renal, embarazo, TCA…) siguen aplicando.

## 8. Modelo comercial configurable (preliminar, sin cobros)

Origen único `app.commercial_config` (versión 1 sembrada desde `src/core/commercial.ts`): Individual $5.000 (1),
Dúo $7.990 (2), Familia $12.990 (4); `salesEnabled` debe ser `false` (la validación rechaza activarlo y subir el tope
de IA del proyecto sobre USD 50). Grupo con estado `ok` / `sobre_capacidad` / `restringido` (vencida/cancelada →
solo lectura, sin borrar datos). Bajar de Familia a Dúo con más de 2 personas se rechaza (nadie sale ni se borra).
Mercado Pago y suscripciones existentes no se tocaron.

**Costo de IA estimado por modalidad (estimación, no medido):** con 60 respuestas/persona/mes a USD 0,0005 y dólar
$950: Individual ~$29, Dúo ~$57, Familia ~$114 al mes. Escenario conservador (150 respuestas a USD 0,0015):
Individual ~$214, Dúo ~$428, Familia ~$855, siempre bajo los topes ($300 por persona; $300/$600/$1.200 por grupo).
Las minutas, compras, PDF y pedidos del grupo no usan IA. El tope por grupo se aplica con la misma reserva atómica en
PostgreSQL de la fase B y nunca supera el tope del proyecto.

## 9. Rendimiento (este contenedor, PostgreSQL 16 / 17)

| Medición | PG16 | PG17 |
|---|---|---|
| Minuta semana, 2 adultos | 77–84 ms | 78–83 ms |
| Minuta semana, 4 adultos | 61–65 ms | 73–74 ms |
| Minuta mes (28 días), 4 adultos | 92–96 ms | 109–110 ms |
| Compras consolidadas (semana / mes, 4) | 8 / 8–9 ms | 14–15 / 11–13 ms |
| PDF familiar detallado del mes | ~6,0 s | ~6,2 s |
| 4 cambios simultáneos (1 gana, 3 reciben 409) | 45–51 ms | 52–62 ms |
| 20 movimientos simultáneos de despensa | 68–80 ms | 76–103 ms |
| Panel, 10.000 cuentas: página 1 / última | 44 / 27 ms | 21 / 22 ms |
| Búsqueda por correo / nombre | 14 / 12 ms | 7 / 7 ms |
| Filtros estado / modalidad / fecha / orden | 19 / 24 / 3 / 19 ms | 23 / 11 / 3 / 19 ms |
| Totales del panel | 32 ms | 27 ms |

Sin `ANALYZE` (justo después de cargar 10.000 filas) la página tardaba ~1,7 s: se agregó el índice
`household_member_user_idx`; en producción autovacuum mantiene las estadísticas.

## 10. Pruebas

- Unitarias: `src/core/c4.test.ts` (motor y modalidades, 14), `src/ai/plan-intents.test.ts` (+9 frases del grupo),
  `src/server/c4.db.test.ts` (12: adultos, invitaciones, fuerza bruta, capacidad concurrente, RLS y aislamiento,
  despensa, minuta con alergia, privacidad de porciones, idempotencia, aceptar/rechazar, revocar, compras, meal prep,
  presupuesto, salir/quitar/transferir/borrar cuenta/eliminar grupo), `src/server/admin.db.test.ts` (10.000 cuentas
  sintéticas `.invalid`, solo en localhost, se borran al terminar), `src/server/c4.perf.db.test.ts`.
  **413/413 en PG16 y 413/413 en PG17.**
- E2E `tests/e2e/c4.spec.ts`: pareja (los 20 pasos pedidos), familia de 4 (correo atado a identidad, código,
  enlace, capacidad, modalidad, aislamiento entre grupos) y panel. **98/98 en PG16 y 98/98 en PG17** con 2 procesos.
  Con 4 procesos simultáneos hubo 1–2 fallas intermitentes por carga en pruebas antiguas (C1 buscador, C3 PDF:
  tiempo de espera / conexión reiniciada) que pasan al repetirlas; quedan anotadas como riesgo de carga del
  contenedor, no como error funcional.
- Errores reales encontrados por las pruebas y corregidos: función de aceptar invitación con `"user"` sin esquema
  (fallaba con invitaciones por correo), hoja de cambios tapada por la barra inferior en móvil, sincronización de
  compras que cambiaba la versión al solo mirar.
- No se usó Gemini; el proveedor simulado no valida Gemini real (sigue **no verificado**).

## 11. Móvil

Revisado en Playwright con iPhone 15 Pro (no es un iPhone real): botones ≥ 44 px, hojas sobre la barra inferior,
safe areas, nada desborda horizontalmente, hora de 24 h, modo oscuro con los mismos tokens. Pendiente probar en
dispositivo real.

## 12. Riesgos y pendientes

- **Inferencia dentro del grupo:** totales y variantes pueden dejar deducir una restricción; se explica en pantalla y
  no se promete anonimato absoluto.
- PDF familiar mensual ~6 s (aceptable, mejorable en fase D).
- Rol de conexión de producción sin verificar (`eat4fun`/`eat4fun_web`): 021 cubre `eat4fun_web`; revisar con
  respaldos.md §6 quinquies antes de desplegar.
- Límite de intentos de invitación en memoria del proceso (un solo servidor hoy; con varios, mover a PostgreSQL).
- Claves de idempotencia de cambios del grupo compartidas por minuta (aleatorias; choque improbable).
- Sin cobros: suscripciones, renovaciones y vencimientos solo preparados (estado y capacidad).
- Respaldo verificado obligatorio antes de aplicar 019–021 en producción; mudanza a Santiago sigue pendiente.

## 13. Entregables

`/mnt/project-files/eat4fun-fase-c4/`: este informe (`EAT4FUN_FASE_C4_INFORME.md`), plan técnico, `capturas/`
(invitaciones, pareja, familia, compras y despensa compartidas, revisión de cambios, propuesta, panel y modalidades),
`ejemplos-pdf/` (minuta familiar detallada, refrigerador, lista de compras, meal prep). En el repositorio:
migraciones 019–021, `CHANGELOG.md`, `docs/operacion/respaldos.md` §6 quinquies, versión `0.9.0-c4`.
