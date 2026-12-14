# Registro de cambios

## 1.0.0-rc.11 · Hoy y Plan simples

- Hoy: un solo número a la vista (kcal que quedan) con una barra; lo comido y los macros, al tocar.
- Hoy: las comidas justo debajo, cada una con un check que la registra de un toque; «Comí otra cosa» para lo demás.
- Hoy: sin botones repetidos («Registrar comida», «Ver diario»); el asistente va después de las comidas.
- Plan: los días y los platos (nombre y kcal); ingredientes, preparación y «Cambiar» al abrir el plato.
- Plan: descargar, nueva minuta, compras, meal prep, juntos y «¿Cambió tu día?» en una fila al final.

## 1.0.0-rc.10 · sin cajas amarillas

- Hoy y Plan ya no muestran «Hoy queda distinto a tu referencia…» (era información sin acción).
- Los avisos de salud del perfil pasan de caja amarilla a una línea gris con ícono «i» y se pueden cerrar («Entendido»); no vuelven en ese teléfono. El aviso de una alergia que el catálogo no reconoce sigue visible y no se puede cerrar.

## 1.0.0-rc.9 · minuta de todos los días

- Almuerzos y cenas parten de platos simples (pollo, carne, atún o huevo con arroz, fideos, papas, ensalada o verduras salteadas): suman los fáciles y rápidos, restan las preparaciones largas o de dificultad media.
- Cazuela, carbonada, pastel, charquicán y otras preparaciones largas o tradicionales: como mucho una por semana (siguen disponibles con «Otro plato»).
- Sin revisión nutricional profesional todavía: son criterios de practicidad, no de nutrición.

## 1.0.0-rc.8 · Hoy muestra lo que comiste

- En «Comidas de hoy», si registraste algo en un momento (con el asistente, foto o a mano) que no fue la comida del plan, esa fila muestra lo que comiste y sus kcal, con check, y abajo «En tu minuta: ~~plato del plan~~». Tocarla abre el diario. La minuta guardada no cambia: es la propuesta; el diario es lo comido.

## 1.0.0-rc.7 · cambiar un plato desde el chat

- El botón del asistente («Cambiar almuerzo de hoy») abre la comida con «Otro plato» desplegado y, si la persona nombró algo («con pollo»), con esa opción ya en vista previa: un toque en «Confirmar cambio» y queda guardado en la minuta.
- La guardia también atrapa afirmaciones en presente («te cambio la cazuela…», «con este cambio te quedan…») y deja solo el botón de la comida.
- «Proponer entrenamiento» solo se ofrece a la IA cuando la persona habla de entrenar (antes, «sí, no quiero cazuela» terminó en «Agregar pesas de 60 min»).

## 1.0.0-rc.6 · el asistente no afirma cambios que no hizo

- Con minuta guardada, el asistente ve las comidas de esa minuta (las mismas de Hoy y Plan) y no las de ejemplo.
- «Cámbiame el almuerzo» con minuta guardada abre la comida real, que muestra opciones y el efecto en el día; el chat no cambia nada.
- «Sí», «cámbialo», «dale» después de hablar de una comida: sin IA, responde que todavía no cambió nada y ofrece el botón real.
- Si la IA afirma que cambió o registró algo, la respuesta se corrige (el chat nunca escribe en la minuta ni en el diario) y no queda como verificada.
- El asistente de Hoy parte en blanco cada vez que se abre la app (o se vuelve a ella después de un minuto); lo conversado queda en «Ver conversación completa».

## 1.0.0-rc.5 · pantallas más despejadas y minuta más variada

- Hoy: las comidas del plan van en una lista compacta (hora, nombre, kcal; al tocar se ve la preparación con ingredientes y macros); el asistente sin cabecera ni rótulo de proveedor y con dos sugerencias; «Modo vida real» y «día de descanso» en una línea; agua compacta («Otra cantidad» se despliega); sin tarjeta de competencia vacía.
- Plan: accesos a Compras, Meal prep y Juntos en una fila; texto de «Genera tu minuta» más corto.
- Minuta (variedad media): no repite un plato en la semana mientras haya alternativas; dos platos del mismo tipo (por ejemplo, cazuela de ave y de vacuno) quedan a 3 días o más; como máximo 2 sopas o caldos por semana.

## 1.0.0-rc.4 · la app se renueva al volver

- La conversación con el asistente es del día: si el último mensaje es de un día anterior (hora de Chile), al abrir la app o al escribir se empieza una nueva. La memoria del asistente se conserva.
- Al volver a abrir eat4fun (sobre todo instalada, que el teléfono deja suspendida), si cambió el día o pasaron más de 4 horas, la app se recarga para mostrar el día de hoy.
- Cambio de comida: cuando la persona nombra un plato, se elige el título exacto o el de más palabras en común (antes bastaba una palabra).

## 1.0.0-rc.3 · marca beta

- eat4fun se identifica como versión beta: insignia «Beta» junto al logo (sitio, barra lateral, Mi cuenta) y en Hoy.
- Los correos desechables se rechazan ya al pedir el enlace (antes, solo al crear la cuenta), sin gastar envíos.
- Pruebas: los topes antiabuso diarios no aplican en la suite (vitest y Playwright crean muchas cuentas desde la misma máquina).

## 1.0.0-rc.2 · apertura pública

- Registro abierto (con `ACCESS_INVITE_ONLY` vacío): 5 días gratis desde la creación de la cuenta y una sola prueba por persona. Se guarda una huella HMAC del correo normalizado (Gmail sin puntos ni «+etiqueta»), que se conserva aunque se elimine la cuenta. Migración 027 (`trial_ledger`, `signup_attempt`).
- Antiabuso: correos desechables, cuentas nuevas por IP por día, tope global diario, enlaces por IP y por correo por hora (todo configurable con `SIGNUP_*`). Better Auth usa la IP real (`cf-connecting-ip`). Los intentos bloqueados se registran con huella de IP, nunca la IP.
- Invitación a instalar la app en celulares («¡Lleva eat4fun contigo!»): instalador nativo en Android, pasos en iPhone/iPad, aviso para abrir en Safari desde apps como Instagram. Se muestra como máximo 2 veces, nunca si ya está instalada. «Instalar aplicación» en Ajustes. Solo informa la instalación cuando el navegador la confirma.
- IA: el onboarding la presenta como recomendada; la foto y el permiso de IA se ocultan si la IA en la nube está apagada en el servidor.
- Panel «Resumen y beta»: registros, activos, pruebas vigentes y vencidas, Gemini (mes, acumulado, % del tope), errores (pantallas, IA, reportados), uso de funciones e intentos bloqueados. Evento nuevo `error_app` (sin mensaje ni URL).
- Ajustes: los accesos de administración solo los ve la administración.
- Pagos (cobros siguen cerrados): un reembolso descuenta una vez los días de ese pago y queda auditado; conciliación global cada hora (`/api/ops/conciliar-pagos`, vigilancia) que no depende del webhook; mensaje claro al terminar la prueba.
- Onboarding: bienvenida breve con lo que hace eat4fun.

## 1.0.0-rc.1 · beta privada (A6)

- Acceso solo por invitación con `ACCESS_INVITE_ONLY=1`: cupo de invitaciones vigentes (`ACCESS_BETA_MAX`, por defecto 20) controlado con bloqueo en la base; quien ya tiene cuenta sigue entrando; la invitación se marca activada al crear la cuenta (la prueba de `ACCESS_TRIAL_DAYS`, 5 días, corre desde ahí).
- Migración 026: `app.beta_invite`, `app.beta_feedback` y nuevas acciones de auditoría (invitar, retirar invitación, extender prueba). El registro de auditoría no guarda correos invitados.
- Mi cuenta: días restantes, evaluación breve al terminar (o el último día), reporte de errores y sugerencias; con la prueba terminada se conserva exportar y eliminar datos.
- Administración: «Prueba +3 días» en Cuentas y panel Ajustes → Cuentas → Beta (invitados, registrados, activos 7 días, días de uso, consumo de IA, funciones más usadas, errores, sugerencias y evaluaciones), sin datos de perfil ni salud. Eventos nuevos `dia_activo` (una vez al día) y `asistente_usado`.
- Página pública `/beta` con las condiciones de participación (no indexada).

## 1.0.0-rc.1 (cierre de A2 y A5, preparación de A6) — 13/12/2026

Sin funcionalidades nuevas; **no desplegado**. Cobros reales bloqueados y `salesEnabled=false`.

- **Pagos (A2, sandbox de Mercado Pago):** una activación fallida ya no deja un pago «pagado» sin días; al abrir
  /cuenta se recupera un pago aprobado propio si falló la vuelta; la vuelta solo informa el estado de órdenes propias;
  /cuenta muestra plan, precio y que el pago no se renueva solo. Pendientes comerciales: webhook real, reembolsos y
  conciliación (ver informe A2).
- **IA (A5, Gemini real con tope):** ayunos de un día o más en lenguaje común se derivan sin IA y nunca quedan en la
  memoria; una suma parcial no se presenta como total; «dame un segundo» no cuenta como respuesta; el cambio de
  comida solo se ofrece si se pide; la explicación técnica del tipo de día solo si se pregunta; frases que no son
  comida no entran al registro; sopaipillas, charquicán y otras preparaciones del catálogo se suman con su porción
  estándar (sin inventar valores); mensajes de seguridad según el riesgo (emergencia 131, *4141, embarazo, menores,
  salud, restricción); los macronutrientes dicen cuál son y su unidad.
- **IA pública apagada:** en producción la IA en la nube requiere además `E4F_AI_PUBLIC=1` (por defecto apagada,
  hasta completar las revisiones nutricional y legal).
- **Economía de la IA:** presupuesto global USD 50/mes sin cambios; `AI_USD_CLP=1100` (referencia conservadora para
  estimar) separado de `AI_LIMIT_USD_CLP=950` (los topes por persona y grupo no cambian); avisos al 50, 75, 90 y 100 %
  del presupuesto global por la vigilancia del servidor (`/api/ops/presupuesto-ia` con `E4F_OPS_TOKEN`); el tope
  nunca sube solo.
- **Pruebas:** arnés A5 (`tests/gemini-real/a5.test.ts`, doble tope persistente, libro aparte y filtro por caso);
  CI sin depender del repositorio apt de Microsoft; esperas de carga en 4 pruebas intermitentes de WebKit/Chromium.

## 1.0.0-rc.1 (preparación de puesta en marcha) — 13/12/2026

Sin funcionalidades nuevas; **no desplegado**. Detalle en `docs/puesta-en-marcha/`.

- **Navegadores:** /plan ya no se desplaza hacia el lado en Safari/WebKit; el registro por texto conserva lo escrito
  antes de que cargue la página; cerrar sesión sale aunque falle la limpieza de cachés. Chromium, Firefox y WebKit
  117/117.
- **Seguridad del asistente:** deriva a un profesional 6 tipos de preguntas de riesgo que antes no derivaba (menores,
  ayunos prolongados, ingesta muy baja, fármacos, enfermedad renal, culpa al comer).
- **Operación:** rol de respaldo de solo lectura (`db/ops/rol-respaldo.sql`), restauración aislada
  (`scripts/restore-aislado.sh`), copia externa del registro de bajas, vigilancia y timers de systemd, bloqueo de
  cobros y modo mantenimiento en el proxy (`deploy/`), respaldo con roles y huellas, retención local de 14 días.
- **Gemini:** arnés de prueba controlada con tope duro de USD 2 (`tests/gemini-real/`), sin llamadas hechas.

## 1.0.0-rc.1 — 13/12/2026 · Fase E: auditoría final, infraestructura, validación y preparación de lanzamiento

Rama `claude/project-thread-rnp1ff` (PR 9); **no desplegado**, `salesEnabled=false`. Detalle en `docs/fase-e/`.

- **Seguridad:** checkout exige `salesEnabled` o `MP_SANDBOX=1`, y `MP_SANDBOX` solo acepta credenciales de prueba;
  administración solo por correos completos; registro de auditoría de administración inmutable (migración 024); CSP
  completa; origen revisado en todas las escrituras; retención (`db/ops/retencion.sql`).
- **Base de datos:** permisos de Better Auth para `eat4fun_web` (023); registro de bajas para que una restauración no
  reactive cuentas eliminadas (025); pool aparte para datos compartidos (corrige un bloqueo mutuo crítico bajo carga).
- **Operación:** respaldos que conservan dueños y permisos, cifrados con age (clave privada fuera del servidor),
  verificación de estructura de seguridad, huellas de conciliación, modo mantenimiento (`E4F_MAINTENANCE`),
  `/api/health`, staging sin indexar, CI en GitHub Actions (PG17, Chromium, Firefox y WebKit).
- **PDF:** cola con 503 y reintento; cantidades «para cocinar» y medidas caseras con rendimientos documentados.
- **Privacidad:** informa que los datos se guardan en São Paulo, Brasil (decisión del propietario).
- **Rendimiento:** logo reducido en pantalla (≈330 KB → ≈85 KB por página); informe de carga aislada.
- Documentos: matriz de riesgos, planes de despliegue/recuperación, respaldos, staging, monitoreo, protocolo Gemini,
  validación comercial en sandbox, paquetes legal y nutricional, guía de dispositivos, beta cerrada y checklist.

## 0.9.1 — 13/12/2026 · Fase D: experiencia multiplataforma, identidad y sitio público

Rama `claude/project-thread-rnp1ff` (PR 9); no desplegado. Detalle en `docs/fase-d.md`.

- **Correcciones de C4 en los generadores:** cantidades «para todo el grupo» en todos los PDF, equivalencias
  cocido→crudo ampliadas (papa al horno y cruda en una línea), porciones de meal prep por integrante, instrucciones sin
  cantidades fijas, productos listos y preparaciones caseras desglosadas, pescado USDA sin llamarse corvina, lechuga
  costina = romana, sin páginas casi vacías. kcal de líquidos con densidad (minuta = diario).
- **Sistema visual centralizado** (tokens CSS/TS con prueba de contraste AA), Inter local, logo oficial sin cambios.
- **Escritorio y tablet:** barra lateral y superior, selector Personal/Grupo, resumen con datos reales, centro de
  progreso por períodos con comparación, calendario semanal con panel lateral, centro de documentos, asistente lateral.
- **PDF familiar mensual de ~6 s a ~0,4 s** (pdfkit volvía a decodificar la fuente en cada cambio de letra).
- **PWA:** service worker solo con estáticos (nunca datos), «Sin conexión», instrucciones de instalación; ya no
  recarga la primera visita.
- **Sitio público:** landing, planes desde la configuración (sin contratación), «Nuestra ciencia» con bibliografía
  verificada, preguntas frecuentes, robots y sitemap.
- Onboarding reanudable sin guardar datos de salud en el dispositivo. Límite de intentos de invitación en PostgreSQL
  (migración 022). Accesibilidad: 0 hallazgos axe WCAG 2.2 AA en 18 pantallas, claro/oscuro, 1440/390.
- Estudio de factibilidad App Store / Google Play (`docs/fase-d-apps-nativas.md`); nada publicado ni contratado.
- Pruebas: 431 unitarias y 113 E2E en PG16 y PG17 (4 procesos). 0 tokens de Gemini.

## 0.9.0-c4 — 13/12/2026 · Fase C, bloque C4: Comamos juntos (pareja y familia) y consolidación

Rama `claude/project-thread-rnp1ff` (PR 9); no desplegado. Detalle en `docs/fase-c4.md`.

- **Grupos de adultos con cuenta propia** (migraciones 019–021): crear, invitar por correo (atado a esa identidad),
  enlace o código (un uso, vencen, revocables, solo hash en la base, intentos limitados), aceptar con nombre visible y
  consentimiento revocable, roles propietario/integrante, permisos, transferir, quitar, salir y eliminar.
- **Privacidad por defecto:** nadie, ni quien administra, ve peso, objetivos, diario, salud o conversaciones de otra
  persona; las porciones ajenas solo si su dueña lo autoriza; revocar invalida al instante su perfil compartido y las
  propuestas pendientes (el diario no cambia).
- **Minuta del grupo** con porciones individuales del motor existente (sin multiplicador fijo), mismo plato, base común
  con variantes o preparaciones separadas; alergias nunca ignoradas; cambios como propuestas con vista previa; la
  minuta personal cambia solo al aceptar.
- **Compras consolidadas, despensa compartida** (movimientos confirmados, sin negativos ni dobles descuentos),
  **presupuesto y precios del grupo, meal prep familiar, PDF familiares** (detallado, refrigerador, compras, meal prep).
- Asistente: 8 pedidos del grupo sin IA. «¿Qué podemos cocinar?» con la despensa del grupo.
- **Modalidades preliminares** Individual $5.000 / Dúo $7.990 / Familia $12.990 en configuración central versionada,
  sin cobros. Tope de IA por grupo dentro del tope del proyecto (sin subirlo).
- **Panel de administración** con paginación real, búsqueda, filtros, orden y totales (probado con 10.000 cuentas
  sintéticas), métricas de uso desde eventos reales sin datos de salud. Exportación v6.
- Pruebas: 413 unitarias (PG16 y PG17) y 98 E2E (PG16 y PG17). 0 tokens de Gemini.

## 0.9.0-c3 — 13/12/2026 · Fase C, bloque C3: vida real, FUN, despensa, compras y meal prep

Rama `claude/project-thread-rnp1ff` (PR 9); no desplegado. Detalle en `docs/fase-c3.md`.

- **Modo vida real** (entrada en Hoy y Plan): no tengo tiempo, voy a comer afuera, ando corto de plata, Momento FUN,
  tengo comida en casa y cambió mi entrenamiento. Propone, muestra el efecto en el día y el usuario confirma.
- **Momento FUN** sin «comida trampa», culpa ni compensaciones; información neutra si el día queda sobre la referencia.
- **Despensa y sobras** persistentes (migración 018), plazos de referencia FSIS, nunca vencidos.
- **Cocina con lo que tienes**, **meal prep** con PDF, **presupuesto** en CLP y **precios propios** (sin inventar ni
  scraping; sin precio no hay total exacto).
- **Compras inteligentes** con despensa: falta comprar, precio, pasar lo comprado a la despensa.
- **129 recetas** (52 nuevas + 12 FUN) con etiquetas calculadas y notas de seguridad alimentaria con fuentes.
- **PDF** rediseñados (logo y contraste, paginación sin páginas de una comida, refrigerador más grande) + formato
  compacto y PDF de meal prep.
- **Correcciones C2:** encabezados, barra y botón con teclado, safe areas, modales, hora de 24 h, contraste, selector
  con catálogo completo, reparto energético, límites de porción, sin repetir en el día, kcal coherentes.
- Asistente: 9 frases de vida real sin IA. Exportación v5.
- Pruebas: 371 unitarias (PG16 y PG17) y 95 E2E (PG16 y PG17). 0 tokens de Gemini; Gemini real no se probó.

## 0.9.0-c2 — 13/12/2026 · Fase C, bloque C2: minutas y PDF

Rama `claude/project-thread-rnp1ff` (PR 9); no desplegado. Detalle en `docs/fase-c2.md`.

- **Minutas guardadas** (migración 017): generador de día, semana, 15 días o mes, sin IA y determinista, con 65
  recetas chilenas simples, gustos, alergias, rutina, tiempo de cocina, variedad, ingredientes a usar y
  entrenamientos. Tolerancias documentadas; si no se puede, explica por qué.
- **Edición parcial con confirmación:** otro plato, más rápida, ingrediente equivalente, porción, hora, bloquear,
  regenerar día o todo y restaurar versión. Versiones inmutables, idempotencia y control de concurrencia.
- **«Me la comí tal cual»** desde la minuta: muestra ingredientes, permite ajustar y confirma; no duplica.
- **PDF** detallado, para el refrigerador y de supermercado, en color o blanco y negro, con opciones y QR opcional.
- **Lista de compras persistente** por sección, con cantidades crudas estimadas y unidades.
- **Asistente:** pedidos de minuta sin IA con botones que llevan a confirmar.
- **Correcciones C1:** alergia con información incompleta no se recomienda; gel fuera de los cálculos; porciones de
  EE. UU. revisadas; peso propio de la unidad; peso comestible/crudo/cocido explícito; brechas chilenas priorizadas.
- Plan: navegación a la semana anterior y siguiente.
- Exportación v4 (minutas, lista y unidades propias).
- Pruebas: 317 unitarias (PG16 y PG17) y 91 E2E (PG16 y PG17). Gemini real no se probó.

## 0.9.0-c1 — 13/12/2026 · Fase C, bloque C1: catálogo y preferencias

Rama `claude/project-thread-rnp1ff` (PR 9); no desplegado. La versión 0.9.0 queda para cuando estén C2, C3 y C4.

- **Catálogo verificable en PostgreSQL** (migración 015, `app.food`): 616 alimentos, 583 de USDA FoodData Central
  SR Legacy (CC0, con FDC id, fecha y fuente) adaptados al español de Chile, y 32 recetas chilenas de referencia con
  ingredientes trazables. Lo desconocido queda desconocido (nunca 0); energía declarada por la fuente, aparte de
  Atwater; densidad para líquidos; porciones caseras. Importación incremental (`npm run db:migrate`). Detalle en
  `db/catalog/FUENTES.md`.
- **Buscador sin IA**: tildes, plural, errores de tipeo, sinónimos chilenos, autocompletado, categorías, alimentos
  propios, favoritos y frecuentes primero, historial de las últimas 30 búsquedas.
- **Texto libre** reconoce el catálogo completo («cazuela de vacuno», «mote con huesillos», «dos sopaipillas»).
- **Selector de preferencias** (migración 016) en el registro y en Perfil → Preferencias alimentarias: alergias
  (estrictas), no tolero, no consumo, no me gusta (blando), me encantan, quiero mantener y patrones, por alimento,
  alérgeno, categoría o texto; declaraciones «Como de todo», «No tengo alergias conocidas», etc. El servidor rechaza
  contradicciones y datos fuera del catálogo; versión para no pisar otro dispositivo. Las cuentas existentes
  conservan su texto anterior.
- **Restricciones ampliadas**: las recetas heredan lo bloqueado de sus ingredientes; con alergias, lo elaborado sin
  ficha completa se advierte. Registrar algo restringido se permite con un aviso.
- **Favoritos y comidas habituales** (`/api/favorites`, `/registro/favoritos`): estrella en cada alimento, «Guardar
  como comida habitual», «Registrar» con confirmación de fecha, momento y cantidades, y «Repetir» las comidas de ayer.
  Idempotentes y con versión.
- **Tu rutina (opcional)**: horarios, comidas al día, tiempo y experiencia de cocina, equipamiento, trabajo y turnos,
  comidas fuera, presupuesto, cocina por lotes, personas, variedad y despensa.
- Exportación v3 con preferencias, favoritos y búsquedas; todo se borra con la cuenta.
- El asistente usa la cifra «te quedan» del servidor (antes podía diferir en 1 kcal por redondeo).
- Pruebas: 270 unitarias (36 contra PostgreSQL 16 y 17) y 86 de navegador. Gemini real no se probó.

## 0.8.0 — 13/12/2026 · Fase B: núcleo nutricional real

Rama `claude/project-thread-rnp1ff` (PR 9); no desplegado.

- **Diario de comidas en PostgreSQL** (migración 010): comidas con fecha, hora, momento (Desayuno, Almuerzo, Once, Cena, Colaciones), origen y alimentos con una copia de sus valores nutricionales al momento de registrar. El servidor calcula energía y macros (Atwater 4/4/9); lo que manda el teléfono como nutrientes se ignora. RLS forzada, idempotencia por clave, versión para editar sin pisar cambios de otro equipo.
- **API:** `/api/meals` (listar, crear), `/api/meals/[id]` (ver, editar, borrar), `/api/day` (balance del día), `/api/foods` (buscar y crear alimentos propios), `/api/water`. Escribir exige sesión, acceso vigente y consentimiento de datos de salud.
- **Formas de registrar:** a mano (buscar alimentos), por texto («dos huevos con una marraqueta y un café con leche»), desde el plan («Me la comí tal cual» y «Comí algo distinto»), desde el asistente y desde la foto (siempre con revisión y confirmación; el asistente nunca dice que algo quedó guardado). Un alimento desconocido no se guarda en 0 kcal ni con valores inventados: se busca o se crea con datos de etiqueta.
- **Pantalla Diario** (`/diario`) y **Hoy** con datos del servidor: consumido, restante y excedido (sin mensajes de culpa), comidas del plan marcadas al registrarlas.
- **Agua real** (migración 012): sin meta universal, unidades configurables, aviso con enfermedad renal.
- **Objetivos por día** (migración 011): los días pasados quedan con el objetivo que tenían; el entrenamiento retroactivo ajusta su día sin contar dos veces.
- **Asistente con el diario real:** responde cuánto queda, proteínas, qué comí hoy y ayer, qué comer de once, con un resumen armado en el servidor; la memoria va delimitada como datos, no como órdenes.
- **Fechas en America/Santiago** (`src/core/dates.ts`): ya no hay fecha fija; cambia a medianoche y respeta el cambio de hora.
- **Varios dispositivos** (migración 013): el estado guarda versiones por sección; si dos equipos chocan, la app muestra «La guardada» o «Recuperar la de este equipo».
- **Correcciones de la fase A:** con enfermedad renal, embarazo o lactancia o trastorno alimentario no se generan planes automáticos (derivación profesional); se puede retirar el consentimiento de datos de salud (exportar, eliminar y soporte siguen disponibles); `/dev/correos` apagado en producción siempre; `?q=` ya no envía solo; tokens de Google no se guardan; exportación v2 con diario, alimentos propios, objetivos y agua.
- **Presupuesto de IA** (migración 014): reserva bajo candado antes de llamar al modelo y límites por persona que sobreviven a un reinicio. Los topes no cambiaron.
- Pruebas: 227 unitarias (28 contra PostgreSQL 16 y 17 con dueño sin superusuario) y 79 de navegador. Gemini real no se probó.

## 0.7.0 — 13/12/2026 · Fase A: estabilización y seguridad

Basado en la auditoría del 13/12/2026 (commit 7d3f807). Rama `claude/project-thread-rnp1ff`; no desplegado.

- **Alergias y restricciones se aplican de verdad** (SEG-01, P0-4). Nuevo motor determinista `src/core/restrictions.ts`: etiquetas de alérgenos y “puede contener” para los 27 alimentos, interpretación de texto libre sin tildes («maní, mariscos y kiwi»), vegano, vegetariano, sin lactosa, celíaco y sin cerdo. Filtra la minuta de todos los tipos de día, las alternativas del asistente, los cambios guardados antes y la lista de compras. Si no reconoce un término o no hay alternativa, lo dice; nunca afirma que algo es seguro.
- **Seguridad nutricional** (SEG-10): sin déficit de energía con bajo peso, embarazo o lactancia y trastorno alimentario; con enfermedad renal, proteína de referencia general (0,8 g/kg) y derivación. Con déficit, la energía no baja del gasto en reposo estimado. El servidor valida el perfil (edad mínima, rangos, objetivo y tamaños) y rechaza menores de 18 aunque el teléfono lo mande.
- **Onboarding obligatorio en el servidor** (P0-3, SEG-09): perfil → privacidad → trato antes de entrar a la app; Google usa `newUserCallbackURL`. Las cuentas existentes completan solo lo que falta.
- **Consentimientos en PostgreSQL** (P0-5, SEG-02): tabla `app.consent` (migración 008) con versión y fecha; nuevo paso «Privacidad» en el registro; el permiso de IA en la nube ya no vive en el teléfono, sobrevive al cierre de sesión y se puede retirar en Perfil. `/api/chat` lee el permiso de la base y calcula objetivos y restricciones con el perfil guardado, no con lo que manda el teléfono.
- **Modo de datos seguro** (SEG-04): en producción siempre «reales» (consentimiento obligatorio y proveedor verificado).
- **No se pierden cambios** (P0-6, SEG-07): las acciones se guardan al tiro y en orden, con reintentos; lo pendiente se envía al ocultar la página; el perfil y el trato esperan la confirmación del servidor antes de avanzar.
- **Sin funciones simuladas en producción** (P0-2): foto, voz, código de barras y otros tipos de foto con resultados fijos quedan solo en demostración (`E4F_DEMO_FEATURES`); «Confirmar y registrar» y «Me la comí tal cual» ya no muestran un éxito falso; agua sin consumo inventado; ninguna integración aparece «conectada»; panel de organización de ejemplo solo para administración.
- **Textos honestos** (P0-9, SEG-05): privacidad detalla qué recibe Gemini y cuánto se guardan los datos; sin «revisión profesional» ni «90 días» ni «30 días para arrepentirte» que no existían.
- **Descargar mis datos y eliminar la cuenta** (P0-7, SEG-03): `GET /api/account/export` y `DELETE /api/account` con confirmación, también desde `/cuenta` con la cuenta pausada. Los pagos quedan anonimizados (migración 009).
- **Presupuesto de IA sin superusuario** (SEG-08): política para el dueño de `app.usage_lines` (migración 007); la prueba que fallaba con un dueño sin privilegios ahora pasa.
- **Seguridad web:** cabeceras propias (marcos, tipo, referer, permisos, HSTS), rechazo de solicitudes de otro origen en las rutas que cambian datos (SEG-12, SEG-19), `/dev/correos` apagado con correo real (SEG-25), confirmación de adulto explícita (SEG-24).
- **Respaldos:** `scripts/backup-db.sh` (cifrado, copia externa opcional) y `scripts/restore-check.sh`, probados en una base local; procedimiento en `docs/operacion/respaldos.md`.
- Corrección visual: los interruptores (`Toggle`) dentro de botones tenían ancho cero y no se podían tocar bien.
- Pruebas: 184 unitarias (12 de ellas contra PostgreSQL con dueño sin superusuario) y 63 de navegador.

## 0.5.0 — 11/12/2026 · Etapa B: cuentas y base de datos (ADR-013)

- **Cuentas con Better Auth:** entrar con Google o con un enlace por correo. Apple aparece preparado, pero apagado.
- **PostgreSQL en Docker con RLS:** memoria, conversación y consumo de IA por cuenta. La base impide ver o escribir datos de otra persona, aunque el código fallara.
- **Permisos en el servidor:** sin sesión, las pantallas llevan a `/entrar` y la API responde 401. El panel de consumo de IA es solo para administración.
- **Correo en modo local:** en desarrollo el enlace aparece en la terminal y en `/dev/correos`; no se envía nada a internet.
- **Cerrar sesión** borra todo lo del teléfono (almacenamiento, cachés de la PWA y service workers); la cuenta conserva su memoria.
- Pruebas: 128 unitarias (4 contra PostgreSQL real) y 57 de navegador, cada una con su propia cuenta.

## 0.4.4 — 10/12/2026 · Más cenas y progreso en frases simples

- **Más alternativas sin carne roja:** la cena suma pollo con quinoa y brócoli, pollo al horno con papas y ensalada, tortilla de huevos con ensalada y pan integral, y lentejas con huevo y ensalada (todas con receta). El almuerzo suma salmón con papas y brócoli.
- **Si la comida ya fue cambiada, la original vuelve a ser una opción**, y si no queda ninguna alternativa, el asistente indica cómo volver a la original.
- **Progreso en frases simples:** "Tu grasa corporal se mantiene estable." y "Tu peso bajó 1,0 kg."; las claves de tendencia dicen solo "estable", "bajó…" o "subió…".
- Pruebas: 124 unitarias y 55 de navegador.

## 0.4.3 — 10/12/2026 · Cuarta ronda con Gemini real

- **"Otra idea para la cena, sin carne roja" ya no cae al respaldo:** si la IA devuelve una respuesta vacía se reintenta una vez pidiendo solo `responder`, y Gemini 3 tiene un tope de salida de 1.500 tokens (su razonamiento cuenta dentro del tope; con 700 a veces no alcanzaba a responder).
- **La tendencia corporal la decide el motor:** nuevas claves `tendencia_peso`, `tendencia_grasa` y `tendencia_musculo` ("estable" cuando el cambio está dentro de la variación del equipo). Si la grasa está estable, el motor ya no atribuye a grasa la baja de peso. Las cifras corporales van con un decimal (antes 0,6 kg se redondeaba a "1 kg").
- **Fotos: brócoli y otros alimentos reconocidos.** El emparejamiento compara sin tildes ni mayúsculas y cubre todo el catálogo (brócoli, posta, pavo, nueces, aceite, salsa de tomate, isotónica, gel).
- **Sin texto repetido:** la clave del motivo trae solo la causa y el sistema quita frases duplicadas seguidas ("es día de descanso porque es día de descanso porque…").
- Pruebas: 122 unitarias.

## 0.4.2 — 10/12/2026 · Correcciones tras la prueba real con Gemini

- **Modelo por defecto: Gemini 3.1 Flash-Lite.** 2.5 Flash-Lite ya no se entrega a cuentas nuevas. Precio en la tabla: USD 0,25 / 1,50 por millón.
- **Firmas de razonamiento de Gemini 3:** se devuelven en cada llamada a herramienta; las llamadas que adelanta el sistema usan la firma comodín de Google. Esto hacía que todas las respuestas cayeran al respaldo.
- **Las llamadas fallidas cuentan en el costo** (tokens de entrada estimados) y se ven en el panel.
- **Recetas en las comidas cambiadas:** toda alternativa que propone el asistente trae su preparación paso a paso, igual que las del plan. Si alguna comida futura no tuviera receta escrita, se arma una básica con sus ingredientes.
- Pruebas: 117 unitarias.

## 0.4.1 — 10/12/2026 · Control interno de consumo de IA

- **Tope interno mensual de USD 50** (decisión de Chelo; configurable con `AI_BUDGET_USD_MONTH` y `AI_BUDGET_BLOCK_USD`). Al llegar, no se llama a la IA: responde el motor y el plan sigue funcionando. Tope por persona: $300 CLP al mes.
- **Costo separado** de conversaciones y análisis de fotos en el panel (solicitudes, tokens, costo total y promedio).
- **Sin duplicados:** la misma solicitud de la misma persona dentro de 20 s devuelve la respuesta anterior, sin llamar ni cobrar de nuevo.
- **Reintentos acotados:** máximo 4 llamadas al modelo por mensaje (`AI_MAX_CALLS_PER_REQUEST`).
- **Cambio de modelo sin tocar código** (`GEMINI_MODEL`); si el modelo no tiene precio en la tabla, el costo se estima alto para no dejar ciego el bloqueo.
- Pruebas: 111 unitarias y 55 de navegador.

## 0.4.0 — 10/12/2026 · IA de pago por consumo: Gemini 2.5 Flash-Lite (ADR-012)

- **Gemini 2.5 Flash-Lite como proveedor principal** (Gemini API, nivel pagado), sin razonamiento y con tope de 700 tokens de salida por llamada. GPT-6 Luna (OpenAI) queda listo como alternativa a evaluar; Groq y Cloudflare siguen como adaptadores. `AI_PROVIDER=auto` elige Gemini si hay clave.
- **Presupuesto en el backend:** tope del proyecto por mes (USD 5 de pruebas; en 0.4.1 pasa a USD 50) y tope por persona ($300 CLP). Al llegar al tope no se llama al modelo: responde el motor y lo avisa. Sobrevive reinicios.
- **Costo por usuario:** cada solicitud guarda su costo estimado con la tabla de precios por modelo (`src/ai/pricing.ts`, con fuente y si está verificada).
- **Panel de consumo de IA** (Perfil → Consumo de IA): presupuesto del mes, costo total, por solicitud, por usuario anónimo y proyectado al mes en USD y CLP frente a la meta, por modelo, por día, fotos, respaldos y errores.
- **Fotos de comida en el asistente:** botón de cámara en Hoy y en el chat. La foto se achica en el teléfono, la IA identifica alimentos y gramos y el motor calcula kcal y macros. No se guarda. Sin un modelo que vea fotos, pide la descripción.
- **Dictado por voz** con el reconocimiento del dispositivo (no se envía audio a la IA).
- **Menos tokens:** mensajes antiguos del historial recortados a 400 caracteres.
- Pruebas: 105 unitarias.

## 0.3.3 — 10/12/2026 · Tercera ronda con Groq real

- **"Cámbiame la cena" ya no cae en error:** con datos adelantados solo se ofrecían `responder` y `recordar`, y si el modelo intentaba volver a llamar a `proponer_cambio_comida` Groq respondía 400. Ahora se ofrecen también las herramientas adelantadas y, si igual pide otra, la ronda se repite con todas.
- **Los errores del proveedor guardan un código corto** (por ejemplo `tool_not_offered` o `tool_use_failed`) en Consumo de IA, sin el detalle, que puede traer texto de la conversación.
- **El porqué del tipo de día:** el motor explica por qué hoy es descanso o entrenamiento y cómo cambian los carbohidratos, y la IA lo recibe como contexto (`{razon_tipo_dia}`, `{comparacion_carbohidratos}`). El respaldo también explica el porqué.
- Pruebas: 94 unitarias.

## 0.3.2 — 10/12/2026 · Segunda ronda con Groq real

- **Sin cuentas a medias:** "{a} - {b}" lo resta el sistema; cualquier cuenta que quede a la vista ("212- 124 g") se rechaza. La IA tiene las claves consumido_* y restante_* para no tener que operar.
- **"Cena sin carne roja":** los esquemas de herramientas ya no usan listas cerradas (Groq rechazaba con error 400 un "cena" en minúscula); el sistema normaliza momento y deporte. El motor entiende exclusiones ("sin carne roja", "nada de lácteos", "no quiero pescado") y el respaldo propone una cena de verdad en vez del resumen del día.
- **Menos llamadas y tokens:** el sistema adelanta los datos que la pregunta claramente necesita y la IA responde en una sola llamada en las preguntas comunes; esquemas más cortos, historial de 6 mensajes y sin repetir herramientas ya entregadas. Control de ritmo bajo el límite de tokens por minuto del plan gratis (espera unos segundos o usa el respaldo) y un reintento tras un 429 con espera corta.
- **Propuestas que se explican:** al proponer un cambio, la respuesta dice qué plato propone, en vez de cuál y cómo se compara. Si la IA no lo nombra, el sistema lo agrega; se quitan las preguntas de "¿confirmas?" porque se confirma con el botón.
- Pruebas: 91 unitarias y 54 de navegador.

## 0.3.1 — 10/12/2026 · Correcciones tras probar con Groq real

- Las unidades ya no se duplican ("745 kcal kcal"): cada clave trae su unidad y se quita la que la IA escriba después.
- Lo que falta para el objetivo viene calculado por el motor (restante de kcal, proteína, carbohidratos y grasas). Si la IA escribe una resta de dos cifras de la misma unidad, la calcula el sistema; cualquier otra fórmula se rechaza y nunca llega a la pantalla.
- Comparar comidas lo hace el motor: diferencia de kcal y proteína y si es chica o importante. Ya no dice "casi igual" cuando no lo es, y la primera alternativa es la más parecida a la original.
- Menos respuestas de respaldo: se reintenta una vez cuando Groq arma mal una llamada a herramienta (error 400 "tool_use_failed"); solo se bloquean valores nutricionales escritos a mano (minutos, horas y conteos sí se permiten), y el error que recibe la IA al reintentar le dice exactamente qué corregir.
- Cada respaldo registra su motivo (validación, fórmula, cifras a mano, sin respuesta) en Perfil → Consumo de IA, sin guardar el contenido.
- Pruebas: 85 unitarias y 54 de navegador.

## 0.3.0 — 10/12/2026 · Asistente con Groq, memoria y control de consumo (rama etapa-a-asistente)

- **IA externa desde el backend:** Groq (plan gratis) como proveedor principal y Cloudflare Workers AI como alternativa; sin modelos en el computador de Chelo ni en el servidor. La clave vive solo en `.env.local` del servidor (ADR-011).
- **Respuestas estructuradas:** la IA responde con la herramienta `responder` y cita las cifras como `{clave}`; el sistema pone los valores del motor y rechaza claves o números inventados (ADR-010).
- **Memoria por persona:** recuerda lo que prefieres, lo que evitas y tus objetivos; el motor no te propone lo que no te gusta. Se ve y se borra en Perfil. Nunca guarda datos de salud.
- **Conversación guardada** por sesión: al volver o recargar sigue ahí. "Nueva conversación" la borra.
- **Origen visible en cada respuesta:** IA, respaldo sin IA o sistema, con el motivo del respaldo.
- **Menos repetición:** sin saludos a mitad de conversación, sin repetir el objetivo del día, humor solo cuando sale natural.
- **Control de consumo:** límites por persona y cupo diario del proyecto bajo el plan gratis, tiempo máximo por llamada y manejo de errores del proveedor. Métricas de tokens, latencia, errores y llamadas por usuario, sin contenido, en Perfil → Consumo de IA.
- **Seguridad:** sesión firmada en cookie httpOnly, datos por usuario validados en el servidor, respuestas sin caché, y "Cerrar sesión y borrar datos de este teléfono".
- Pruebas: 80 unitarias (incluye aislamiento entre sesiones, límites, métricas sin contenido y formato de Groq) y 54 de navegador.


## 0.2.0 — 10/12/2026 · Asistente con IA real (Etapa A)

- **El asistente es el protagonista de Hoy:** va justo después del saludo, responde ahí mismo, muestra los últimos intercambios y sugerencias según la respuesta, y "Ver conversación completa" abre el chat con la misma conversación.
- **IA conversacional real con Ollama local** (gratis, los datos no salen del computador). Si Ollama no está corriendo, responde el modo simulado sin red. Proveedores intercambiables por `.env.local`: Ollama, Groq, Gemini y Cloudflare, todos por el formato compatible con OpenAI, sin SDK ni dependencias nuevas (ADR-010).
- **La IA conversa, eat4fun calcula:** la IA pide herramientas (resumen del día, estrategia de entrenamiento, progreso corporal, cambiar una comida, estimar una comida en texto, proponer un entrenamiento) y el motor hace todos los cálculos. Un verificador rechaza cualquier número que no venga del sistema: reintenta una vez y, si insiste, responde con el resumen que escribió el motor.
- **Acciones con confirmación:** "Cámbiame la cena" propone otra comida con porciones ajustadas a los mismos macros; se aplica con un toque y queda marcada "Cambiada" en Hoy y Plan, con opción de volver a la original. "Otra opción" muestra la siguiente alternativa. Proponer un entrenamiento muestra cómo cambia el objetivo antes de agregarlo.
- **Personalidad y seguridad:** el estilo, el trato y los garabatos autorizados van en las instrucciones y además se filtran después de la IA (nada no autorizado llega a la pantalla). Ante dolor, mareos, embarazo, medicamentos o conductas de riesgo responde el sistema, sin IA y sin humor.
- **Privacidad:** a la IA va solo el contexto mínimo del día (nunca nombre completo, correo ni anamnesis). Nuevo ajuste **"Permitir IA en la nube"** (apagado por defecto): sin él, nada se envía a proveedores externos. La conversación vive en memoria y no se registra en logs.
- Pruebas: 62 unitarias (incluye un servidor falso que habla el formato de Ollama) y 49 de navegador.


## 0.1.5 — 10/12/2026 · Lector real de informes Fitdays

- **Bioimpedancia ya no es simulada:** sacas una foto o subes la captura del informe y la app lee los valores **en el teléfono** con OCR local (tesseract.js). La imagen no se sube a ningún servidor ni a IA externa y no se guarda (ADR-009).
- Lector del formato **Fitdays** en español: peso, masa grasa y %, músculo esquelético, masa muscular total, agua, masa ósea y proteica, masa libre de grasa, grasa visceral, metabolismo basal, grasa subcutánea, edad corporal y cintura/cadera, más la fecha. Recupera decimales que el OCR pierde, descarta lecturas imposibles y revisa que peso, grasa y masa libre de grasa cuadren.
- Nunca lee nombre, ID, género, edad ni estatura de la cabecera.
- Si la evaluación anterior es de otro equipo (por ejemplo InBody), avisa que no se comparan directo; si el peso cambia más de 10 %, pide confirmar que el informe sea de la persona.
- "Probar con un informe ficticio" usa una imagen de ejemplo con datos inventados.
- Pruebas: 43 unitarias y 48 de navegador (incluye OCR real sobre la imagen ficticia y verifica que no salga ninguna petición a internet).

## 0.1.4 — 10/12/2026 · Nuevo nombre: eat4fun

- La app pasa a llamarse **eat4fun** (antes NutriPlan): logo, título, metadatos, nombre en la pantalla de inicio del iPhone, paquete y documentación (ADR-008).
- Manifest PWA (`/manifest.webmanifest`) e ícono con el nuevo nombre.
- El repositorio de GitHub mantiene el nombre `nutriplan` hasta que Chelo decida renombrarlo.

## 0.1.3 — 10/12/2026 · Pulido tras revisión (misma identidad visual)

- **Una sola fuente de datos:** Hoy, Plan, Calendario, Entrenamiento y el asistente leen los mismos entrenamientos y el mismo cálculo del día. Las actividades recientes ya no son una lista aparte; el Plan muestra cualquier semana del calendario; evaluaciones y próxima evaluación salen del mismo registro (ADR-007).
- **Cálculos consistentes:** la minuta se ajusta para calzar con el objetivo (energía ±2 % y cada macro ±5 %; antes la proteína podía quedar 20 % arriba). La energía siempre es 4P+4C+9G, igual que los objetivos. Comidas y total del día cuadran exacto en pantalla.
- **Estrategia deportiva según la sesión real:** antes, durante y después según deporte, duración, esfuerzo, hora, peso y si hay otra sesión el mismo día. Las sesiones de más de 2,5 h suben el objetivo del día. La competencia indica carga de carbohidratos solo si dura 90 min o más (la del ejemplo, 80 min, no la necesita).
- **Asistente en Hoy** con sugerencias según el día; el botón flotante sigue en las demás pantallas. Nuevas respuestas: qué comer antes de entrenar y qué cenar con lo que te queda.
- Botones visibles de **Bioimpedancia** y **Medidas** en Progreso y en el registro rápido (+).
- Ingredientes que se **expanden y contraen** en Hoy y Plan; tocar la comida abre la preparación completa.
- Saludo corto y sin números; mensajes con variantes que rotan y máximo un remate por mensaje.
- Contraste de textos secundarios sobre 4,9:1 en claro y oscuro, áreas táctiles de 44 px, foco visible, safe areas laterales y sin zoom automático en iOS.
- Pruebas: 36 unitarias y 48 de navegador.

## 0.1.2 — 10/12/2026 · Preparación, InBody y medidas

- Tocar cualquier comida (en Hoy o en la Minuta) abre su detalle: kcal y macros, ingredientes con gramos, preparación paso a paso que se puede ir marcando, tiempo, dificultad y un consejo. Recetas de ejemplo para las 13 comidas.
- Botón **Agregar InBody** en Progreso y en Perfil: subir PDF o foto del informe, lectura (simulada en el prototipo), valores editables con nivel de confianza, interpretación en palabras simples comparada con la evaluación anterior y guardado en el historial (ADR-006).
- **Medidas antropométricas** en el perfil (`/medidas`): peso, estatura, cintura, cadera, cuello, brazo y muslo, con validación de rangos, historial e indicadores IMC, cintura/talla y cintura/cadera.
- Evaluaciones y medidas se guardan en el navegador del prototipo; "Restablecer el prototipo" las limpia.
- Pruebas: 27 unitarias y 44 de navegador.

## 0.1.1 — 10/12/2026 · Ajuste tras revisión

- Todos los días parten como descanso; agregar un entrenamiento en Hoy, Plan o Calendario cambia el tipo de día y recalcula la minuta al instante, con opción de deshacer (ADR-005).
- Entrenamientos guardados en el navegador del prototipo; "Restablecer el prototipo" los limpia.
- La anamnesis ya no pide días fijos de entrenamiento.
- El asistente responde con el tipo de día real.
- Pruebas: 21 unitarias y 35 de navegador.

## 0.1.0 — 10/12/2026 · Fase 1: prototipo navegable

- 15 pantallas mobile-first con modo claro, oscuro y automático.
- Botón central de registro rápido (toque: abanico; mantener: voz) y pestaña Plan con Minuta y Calendario (D34).
- Motor de personalidad con 5 estilos, trato masculino, femenino o neutro, apelativos autorizados uno a uno, palabras bloqueadas, regla de push sin garabatos y modo prudente (D13, D33).
- Verificación de factibilidad de macros (±2 %) y validación de etiquetas (±15 %) en `src/core`.
- Adaptadores de IA simulados (visión, voz, asistente) y parser local de texto que funciona sin IA.
- Registro ADR (D1–D34, ADR-000 a ADR-003) y roadmap con costos por categoría.
- Pruebas: 15 unitarias y 34 de navegador.
