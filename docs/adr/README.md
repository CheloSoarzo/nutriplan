# Registro de decisiones de arquitectura (ADR) — eat4fun (antes NutriPlan)

Fuente: propuesta de arquitectura v0.3, aprobada por Chelo el 10/12/2026.
Documento de referencia: https://claude.ai/artifact/VPkZajFE5jn69SPMprs6nS

Formato de cada entrada: decisión, motivo y consecuencias. Estado: **Aceptada** salvo que se indique otra cosa.
Una decisión no se edita: si cambia, se agrega una entrada nueva que la reemplaza y la anterior se marca **Reemplazada por ADR-xxx**.

## Índice

| ADR | Tema | Estado |
| --- | --- | --- |
| [000](#adr-000-arquitectura-general-v03) | Arquitectura general v0.3 | Aceptada |
| [001](#adr-001-estrategia-bootstrap) | Estrategia bootstrap y clasificación de costos | Aceptada |
| [002](#adr-002-reglas-de-trabajo) | Reglas de trabajo y autorizaciones | Aceptada |
| [003](#adr-003-fase-1-prototipo-en-la-misma-base-del-producto) | Fase 1: prototipo en la misma base del producto | Aceptada |
| [004](#adr-004-repositorio-público-en-github) | Repositorio público en GitHub (modifica D12) | Aceptada |
| [005](#adr-005-descanso-por-defecto-y-tipo-de-día-según-entrenamientos) | Descanso por defecto; el tipo de día lo definen tus entrenamientos | Aceptada |
| [006](#adr-006-informes-de-bioimpedancia-y-medidas-antropométricas) | Informes de bioimpedancia y medidas antropométricas | Aceptada |
| [007](#adr-007-fuente-única-energía-atwater-y-estrategia-deportiva-por-sesión) | Fuente única, energía Atwater y estrategia deportiva | Aceptada |
| [008](#adr-008-cambio-de-nombre-nutriplan--eat4fun) | Cambio de nombre a eat4fun | Aceptada |
| [009](#adr-009-lectura-de-informes-de-bioimpedancia-con-ocr-local) | Lectura de informes con OCR local | Aceptada |
| [010](#adr-010-asistente-con-ia-real-la-ia-conversa-el-motor-calcula) | Asistente con IA: la IA conversa, el motor calcula | Aceptada |
| [011](#adr-011-ia-externa-desde-el-backend-groq-sin-modelos-en-equipos-propios) | IA externa desde el backend, sin modelos propios | Modificada por 012 |
| [012](#adr-012-ia-de-pago-por-consumo-gemini-25-flash-lite-con-gpt-6-luna-como-alternativa) | IA de pago por consumo: Gemini Flash-Lite (3.1 por defecto) | Aceptada |
| [013](#adr-013-etapa-b-cuentas-con-better-auth-y-postgresql-con-rls) | Etapa B: Better Auth y PostgreSQL con RLS | Aceptada |
| [D01–D12](#d01d12-decisiones-de-la-v01) | Decisiones de la v0.1 | Aceptadas |
| [D13–D24](#d13d24-decisiones-de-la-v02) | Decisiones de la v0.2 | Aceptadas con modificaciones |
| [D25–D34](#d25d34-decisiones-de-la-v03) | Decisiones de la v0.3 | Aceptadas con modificaciones |

---

## ADR-000 Arquitectura general v0.3

- **Decisión:** monolito modular con Next.js (App Router) y TypeScript; dominio puro en `src/core` (sin BD ni IA); PostgreSQL + Prisma con RLS forzado; Better Auth; Zod; pg-boss para trabajos; PWA con Serwist; Vitest y Playwright; Docker Compose local (app, worker, postgres, clamav, minio).
- **Motivo:** un solo desarrollador con IA necesita una pieza desplegable, tipada de punta a punta y con aislamiento de datos garantizado por la base.
- **Consecuencias:** la IA nunca calcula cifras nutricionales; solo percibe (visión, voz, lenguaje) y redacta. El motor determinista y el catálogo calculan. Toda tabla con datos de usuario u organización exige RLS (verificado en CI).

## ADR-001 Estrategia bootstrap

- **Decisión:** el desarrollo, la administración, el mantenimiento y el soporte inicial los hace el propietario con asistencia de IA. No se presupuestan contrataciones externas (redactores, diseñadores, desarrolladores, agencias, oficinas).
- **Criterios de herramientas:** primero gratuitas, open source y autoadministradas, con licencia comercial verificada; evaluar alternativas locales antes de cualquier API pagada; reutilizar infraestructura existente solo si no compromete el aislamiento ni la seguridad de otros sistemas productivos.
- **Clasificación obligatoria de costos:**
  1. Desembolsos reales.
  2. Costos variables por consumo.
  3. Costos futuros.
  4. Validaciones profesionales necesarias.
  5. Valoración del trabajo propio (no es desembolso).
  6. Obligaciones tributarias aplicables (separadas de las proyecciones antes de impuestos).
- **Consecuencias:** las proyecciones de la v0.3 que incluían horas de soporte pagadas y emisor de boletas se reclasifican: el soporte pasa a "valoración del trabajo propio" y las boletas a "costos futuros". Ningún costo hipotético de contratación se presenta como gasto mensual. La clasificación vigente está en [`docs/roadmap.md`](../roadmap.md#costos-por-categoría).

## ADR-002 Reglas de trabajo

- Desarrollo **local** por fases autorizado. Cada fase cierra con pruebas en verde, documentación, registro de cambios y aprobación de Chelo.
- Requieren autorización explícita: contratar servicios, solicitar accesos comerciales, desplegar, commits remotos, instalar dependencias no justificadas.
- No usar datos ficticios como información verificada (los datos de ejemplo se marcan como tales).
- No enviar la anamnesis clínica completa a servicios de IA externos; sin datos sensibles en logs, analítica o errores; sin entrenar modelos con fotos o datos personales sin autorización específica.

---

## D01–D12 (decisiones de la v0.1)

| # | Decisión |
| --- | --- |
| D1 | Núcleo y MVP+ completos antes del lanzamiento comercial |
| D2 | Better Auth |
| D3 | Asistente IA dentro del lanzamiento |
| D4 | RLS en PostgreSQL desde el inicio, diseñado junto con Prisma y el manejo de conexiones |
| D5 | Comidas libres como atributos de la comida planificada |
| D6 | Generador de minutas heurístico |
| D7 | Anamnesis progresiva |
| D8 | Fuentes de catálogo con licencias verificadas |
| D9 | Reglas clínicas como borrador hasta validación |
| D10 | Validación nutricional antes del piloto |
| D11 | Revisión legal antes de usuarios reales |
| D12 | Repositorio privado y Docker local · **Modificada el 10/12/2026:** Chelo decidió que el repositorio de GitHub sea público (ver ADR-004) |

## D13–D24 (decisiones de la v0.2)

| # | Tema | Decisión aprobada | Cambio respecto de la propuesta |
| --- | --- | --- | --- |
| D13 | Estilo Chileno sin filtro | Aprobado con consentimiento explícito | — |
| D14 | Biblioteca de mensajes | La escribe el equipo propio con asistencia de IA | Sin redactor externo |
| D15 | Carga de evaluaciones | Con autorización del usuario | — |
| D16 | Estructura | NutriPlan es un producto independiente de Templo M | No se constituye una nueva sociedad por ahora |
| D17 | Lectura de informes | Extracción local primero; IA como respaldo | — |
| D18 | Precio e impuestos | Precio objetivo $5.000 CLP; proyecciones antes de impuestos separadas de las obligaciones tributarias | No se contrata sistema de facturación durante el desarrollo |
| D19 | Pagos | Solo la arquitectura (`PaymentProvider`) queda preparada | Contratación de pasarela postergada |
| D20 | Cuota de conversaciones | Sin cuota definitiva; se mide el consumo real en el piloto | Se descarta fijar 300 mensajes por ahora |
| D21 | Retención de conversaciones | 90 días, configurable | — |
| D22 | Período de prueba | 14 días | — |
| D23 | Piloto | Gratuito en Templo M, después de la validación nutricional y de privacidad | Se agrega la validación de privacidad como condición |
| D24 | Desvinculación del gimnasio | Solo registros operativos autorizados, sujeto a obligaciones legales | — |

## D25–D34 (decisiones de la v0.3)

| # | Tema | Decisión aprobada | Cambio respecto de la propuesta |
| --- | --- | --- | --- |
| D25 | Strava | Integración directa postergada hasta verificar sus condiciones; se mantiene la importación manual de archivos | Postergar en lugar de descartar |
| D26 | Garmin, Suunto, Wahoo | Se preparan los adaptadores (`ActivityProvider`) | No se solicitan accesos comerciales sin autorización |
| D27 | App | PWA primero; futura app con Capacitor | — |
| D28 | Fotos de comida | Retención configurable. Por defecto la imagen se elimina al confirmar el análisis, salvo que el usuario decida conservarla | Reemplaza los 30 días propuestos |
| D29 | Cuota de fotos | Cuotas configurables; pruebas con 5 análisis diarios por usuario y medición del costo real | Cuota configurable, no fija |
| D30 | Modelo de visión | Benchmark con alimentos y platos chilenos; se priorizan modelos económicos que cumplan los criterios de precisión | — |
| D31 | Catálogo colaborativo | Revisión antes de publicar productos globalmente | — |
| D32 | Voz | Primero el reconocimiento gratuito del dispositivo, cuando sea compatible y adecuado para la privacidad; evaluar Whisper local; API pagada solo como respaldo | Invierte el orden propuesto |
| D33 | Vocabulario | Vocabulario personalizado, incluidos «wn», «weón», «weona» y «culiao», exclusivamente según las preferencias autorizadas por cada usuario adulto | «culiao» queda aprobado bajo autorización individual. Se mantiene la regla de no usar «culia» automáticamente |
| D34 | Navegación | Botón central de registro rápido y pestaña Plan con Minuta y Calendario | — |

## Pendientes que no bloquean el desarrollo local

- Informes Kinegun de ejemplo (fase de composición corporal).
- Validación nutricional y revisión legal y de privacidad (antes del piloto).
- Criterios numéricos de precisión del benchmark de fotos (D30), a fijar antes de ejecutarlo.

---

## ADR-003 Fase 1: prototipo en la misma base del producto

- **Fecha:** 10/12/2026 · **Estado:** Aceptada
- **Decisión:** el prototipo navegable se construye con el mismo stack aprobado (Next.js 16, React 19, TypeScript, Tailwind CSS 4) y en el mismo repositorio, con datos ficticios en `src/mocks` y adaptadores de IA simulados en `src/adapters/ai.ts`. El dominio puro (`src/core`) ya contiene la verificación de factibilidad de macros y el motor de personalidad, con pruebas.
- **Motivo:** evita construir dos veces (un prototipo desechable y luego el producto); las pantallas validadas se conservan y en las fases siguientes se reemplazan los datos ficticios por repositorios con RLS y los adaptadores simulados por los reales, sin tocar la interfaz.
- **Consecuencias:** dependencias mínimas: `next`, `react`, `react-dom`, `lucide-react` (ícono, licencia ISC). Desarrollo: `typescript`, `tailwindcss`, `vitest`, `@playwright/test` (todas MIT o Apache-2.0). No hay base de datos, autenticación, PWA ni Docker en esta fase: entran en la Fase 2. Sin servicios externos ni fuentes web externas (se usa la fuente del sistema).

## ADR-004 Repositorio público en GitHub

- **Fecha:** 10/12/2026 · **Estado:** Aceptada · **Modifica:** D12 (repositorio privado)
- **Decisión:** el código se publica en `github.com/CheloSoarzo/nutriplan` como repositorio **público**, por decisión explícita de Chelo.
- **Consecuencias:** nunca se suben secretos, archivos `.env`, datos reales de alumnos, informes Kinegun reales ni fotos; los datos de `src/mocks` son ficticios. Las credenciales futuras van solo en variables de entorno locales (`.env` está en `.gitignore`). Si el producto lo requiere, el repositorio puede volver a privado.

## ADR-005 Descanso por defecto y tipo de día según entrenamientos

- **Fecha:** 10/12/2026 · **Estado:** Aceptada · **Origen:** revisión de la Fase 1 por Chelo
- **Decisión:** todos los días parten como **descanso**. No hay patrón semanal fijo ni días de entrenamiento supuestos. Cuando la persona agrega un entrenamiento (planificado o realizado) a un día, el tipo de día se recalcula (`src/core/day-type.ts`) y la minuta de ese día se ajusta sola. Quitarlo devuelve el día a descanso.
- **Regla (borrador hasta validación nutricional, D9):** fuerza → fuerza; resistencia < 90 min → aeróbico; resistencia ≥ 90 min → prolongado; esfuerzo percibido ≥ 8 → intenso; dos sesiones → doble sesión; caminata y movilidad no cambian el día.
- **Consecuencias:** el cambio de minuta por agregar un entrenamiento no pide una confirmación aparte, porque agregar el entrenamiento ya es la acción de la persona; se muestra qué cambió y se puede deshacer. Las kcal del reloj siguen sin sumarse.

## ADR-006 Informes de bioimpedancia y medidas antropométricas

- **Fecha:** 10/12/2026 · **Estado:** Aceptada para el prototipo · **Origen:** revisión de la Fase 1 por Chelo
- **Decisión:** la persona puede subir su informe InBody (u otro equipo de bioimpedancia). Los valores se extraen con un `ReportExtractor` (`src/adapters/ai.ts`), se muestran **editables y con nivel de confianza**, y solo se guardan cuando la persona confirma. La interpretación es **determinista y local** (`src/core/body.ts`): compara con la evaluación anterior, trata como "estable" los cambios menores a la variación del equipo y nunca diagnostica.
- **Extracción:** en la Fase 1 es simulada. Después: texto del PDF y OCR en el servidor propio (D17); IA externa solo como respaldo, sin anamnesis y con el archivo borrado al confirmar salvo que la persona elija conservarlo (D28). Para construir el lector real se necesita un informe de ejemplo **anonimizado**; no se sube al repositorio.
- **Medidas antropométricas:** registro manual en el perfil con IMC, cintura/talla y cintura/cadera. Las notas usan referencias generales y derivan al nutricionista; no hay categorías clínicas.
- **Borrador hasta validación nutricional (D9, D10):** umbrales de "variación del equipo" (grasa 1 punto, músculo 0,5 kg, peso 0,5 kg, visceral 1 nivel), textos de interpretación y uso del metabolismo basal. El plan no cambia automáticamente con estos datos.

## ADR-007 Fuente única, energía Atwater y estrategia deportiva por sesión

- **Fecha:** 10/12/2026 · **Estado:** Aceptada para el prototipo · **Origen:** revisión de Chelo (pulido sin rediseño; dirección visual oscura con lima aprobada)
- **Fuente única:** todas las pantallas calculan el día con `buildDay(fecha, entrenamientos)` desde el mismo estado. No hay listas paralelas de actividades ni fechas de evaluación fijas en las pantallas.
- **Energía:** la kcal de cada alimento se calcula con 4/4/9 desde sus macros, igual que los objetivos, para que kcal y macros cuadren en todas partes. La kcal de la etiqueta se usa solo para validar coherencia (±15 %).
- **Ajuste de porciones:** `src/core/fit.ts` escala los alimentos según su macro dominante (entre 50 % y 180 % de la porción base, redondeo a 5 g). Tolerancia: energía ±2 %, cada macro ±5 %. Es un borrador del generador heurístico (D6).
- **Estrategia deportiva:** `src/core/sport-fuel.ts`, basada en guías generales (Burke y cols. 2011; Jeukendrup 2014; posición ACSM/AND/DC 2016): durante la sesión 0 g/h bajo 60 min, 30 g/h hasta 2 h, 60 g/h hasta 2,5 h y 75 g/h sobre eso; comida previa de 1 a 2 g/kg; 0,3 g/kg de proteína después; recarga rápida si hay otra sesión en menos de 8 h; carga de carbohidratos de 10 a 12 g/kg solo para competencias de 90 min o más. **Borrador hasta validación nutricional (D9).**

## ADR-008 Cambio de nombre: NutriPlan → eat4fun

- **Fecha:** 10/12/2026 · **Estado:** Aceptada · **Origen:** decisión de Chelo
- **Decisión:** el producto se llama **eat4fun**, escrito en minúsculas. Cambian el nombre visible, el logo, los metadatos, el manifest PWA, el nombre del paquete y la documentación.
- **Sin cambios por ahora:** el repositorio `github.com/CheloSoarzo/nutriplan`; renombrarlo queda a decisión de Chelo (GitHub redirige el nombre antiguo). Las decisiones anteriores que dicen "NutriPlan" se mantienen como registro histórico.
- **Pendiente antes de lanzar:** revisar disponibilidad del dominio y del nombre en las tiendas, y búsqueda de marca en INAPI. No se hace ningún registro ni compra sin autorización.

## ADR-009 Lectura de informes de bioimpedancia con OCR local

- **Fecha:** 10/12/2026 · **Estado:** Aceptada · **Origen:** Chelo envió un informe de ejemplo; su gimnasio usa básculas **Fitdays** (no InBody).
- **Decisión:** la imagen del informe se lee en el navegador con **tesseract.js 7.0.0** (Apache-2.0) y los datos de idioma español de **@tesseract.js-data/spa 1.0.0** (MIT). Los archivos se copian a `public/ocr` desde `node_modules` (`scripts/copy-ocr-assets.mjs`, en `.gitignore`), así que no se usa ningún CDN: la imagen no sale del teléfono. Costo: 0; peso de descarga ≈ 8 MB la primera vez (queda en caché del navegador).
- **Lector:** `src/core/report-parser.ts`, determinista y con pruebas. Formato Fitdays en español; InBody se detecta y usa las mismas etiquetas cuando coinciden, y su formato propio se agrega cuando haya un ejemplo. La persona siempre revisa y confirma los valores; nada se guarda solo.
- **Privacidad:** no se leen datos de la cabecera (nombre, ID, género, edad, estatura). El informe real que envió Chelo se usó solo localmente para calibrar y **no está en el repositorio**; las pruebas usan textos e imagen ficticios.
- **Comparabilidad:** cada evaluación guarda el equipo (`device`). Equipos distintos no se comparan directo. "Masa muscular" de Fitdays no equivale a "masa muscular esquelética": se guarda aparte y el seguimiento usa músculo esquelético.
- **Pendiente:** PDF con texto (hoy se pide captura), formato InBody propio, y validar con el nutricionista qué indicadores mostrar (D10).
- **Dependencia nueva justificada:** es necesaria para que la lectura sea real y local, en línea con D17 (extracción local primero) y la estrategia bootstrap (gratis, open source, sin API pagada).

## ADR-010 Asistente con IA real: la IA conversa, el motor calcula

- **Fecha:** 10/12/2026 · **Estado:** Aceptada (modificada por ADR-011 en el proveedor) · **Origen:** propuesta técnica aprobada por Chelo
- **Decisión:** el asistente usa un modelo de lenguaje con **tool calling**. La IA interpreta, propone y conversa; todos los valores nutricionales salen de herramientas del motor (`src/ai/tools.ts`).
- **Respuesta estructurada y validada:** la IA termina siempre con la herramienta `responder` (`mensaje` + `sugerencias`). En el mensaje, cada cifra va como `{clave}` (por ejemplo `{restante_kcal}`) y el sistema pone el valor que calculó el motor. El validador rechaza claves que no existen y números de nutrición escritos a mano; hay un reintento y, si falla, responde el motor con su propio resumen, **marcado como "Respaldo sin IA"**. La detección de números en el texto queda como segunda capa, no como la única.
- **Personalidad:** estilo, trato y garabatos autorizados en las instrucciones, y filtro de vocabulario después de la IA (D33). Sin saludos una vez empezada la conversación (también se quitan en el servidor), sin repetir el objetivo del día si no lo preguntan, humor solo cuando sale natural. Riesgo clínico: respuesta fija del sistema, sin IA y sin humor.
- **Memoria por persona:** herramienta `recordar` (preferencias, lo que evita, objetivos, contexto). Máximo 30 notas, sin duplicados, y **nunca datos clínicos** (se descartan en el servidor; van en la anamnesis, que no sale a la IA). El motor no propone lo que la persona evita. La persona ve y borra cada nota en Perfil. Etapa A: archivos en `.data/` (fuera del repo); Etapa B: PostgreSQL con RLS, misma interfaz `UserStore`.
- **Origen visible:** cada respuesta indica si fue IA, respaldo sin IA o respuesta del sistema, y por qué se usó el respaldo (sin clave, límite gratis, demora, error).
- **Pendiente:** benchmark de preguntas reales en español de Chile, streaming, voz con el reconocimiento del dispositivo (D32), validación nutricional de los textos (D9, D10).

## ADR-011 IA externa desde el backend (Groq), sin modelos en equipos propios

- **Fecha:** 10/12/2026 · **Estado:** Aceptada, modificada por ADR-012 (proveedor de pago) · **Origen:** modificación de Chelo a la propuesta técnica
- **Decisión:** no se instala Ollama ni se ejecutan modelos en el computador de Chelo ni en el futuro servidor Vultr (que tendrá backend, frontend y base de datos). La IA es una **API externa llamada solo desde el backend**, igual que en producción. Desarrollo: **Groq, plan gratis**, modelo `openai/gpt-oss-20b` (licencia Apache-2.0), `tool_choice: required` y `reasoning_effort: low`. Alternativa evaluada: **Cloudflare Workers AI** (plan gratis diario, `@cf/qwen/qwen3-30b-a3b-fp8`). Ambos por `ChatProvider` y el formato compatible con OpenAI: cambiar de proveedor es cambiar `AI_PROVIDER` en `.env.local`. Gemini queda disponible pero no recomendado (su plan gratis puede usar los datos). El adaptador de Ollama queda solo como opción técnica, fuera de la arquitectura.
- **Claves:** solo en `.env.local` del servidor (en `.gitignore`); nunca en el repositorio público ni en el teléfono.
- **Datos:** `AI_DATA_MODE=ficticios` en desarrollo. Con `reales`, solo proveedores listados en `AI_VERIFIED_PROVIDERS` (vacío hasta revisar condiciones de privacidad, retención y tratamiento) **y** con el permiso "Permitir IA en la nube" de la persona. Groq declara que no retiene datos de inferencia por defecto salvo registros de abuso por hasta 30 días, y ofrece retención cero (Data Controls); hay que activarla y confirmarlo en la revisión legal antes del piloto (D11).
- **Control de consumo:** límites por persona (6 por minuto, 100 por día), cupo del proyecto bajo el plan gratis (800 solicitudes y 150.000 tokens diarios; Groq gratis para gpt-oss-20b: 30 por minuto, 1.000 por día, 8.000 tokens por minuto y 200.000 por día, según su página de límites revisada el 9/12/2026), tiempo máximo de 25 s por llamada, máximo 4 rondas por respuesta y errores clasificados (demora, límite, clave, caída, respuesta inválida) con respaldo del sistema.
- **Métricas:** por solicitud se guardan proveedor, modelo, modo, llamadas, tokens de entrada y salida, latencia, error y un hash del usuario. **Nunca el contenido.** Resumen en Perfil → Consumo de IA, con estimación de costo por suscriptor si se configuran precios.
- **Seguridad desde la Etapa A:** sesión con cookie httpOnly firmada con HMAC (el teléfono no elige de quién son los datos), almacenamiento por usuario validado en el servidor, respuestas privadas con `Cache-Control: no-store`, y "Cerrar sesión" que borra datos del servidor, almacenamiento local, cachés y service workers del teléfono. En la Etapa B el id de usuario pasa a Better Auth y los datos a PostgreSQL con RLS.
- **Sin costos:** no se activa facturación ni planes pagados. Si el cupo gratis se agota, el asistente responde con el respaldo del sistema hasta el día siguiente.

## ADR-012 IA de pago por consumo: Gemini 2.5 Flash-Lite, con GPT-6 Luna como alternativa

- **Fecha:** 10/12/2026 · **Estado:** Aceptada · **Origen:** cambio de decisión de Chelo (modifica ADR-011 en el proveedor y en "sin costos")
- **Decisión:** proveedor principal **Gemini 2.5 Flash-Lite** por la Gemini API, nivel pagado (pago por consumo), con razonamiento apagado (`reasoning_effort: none`) y un tope de 700 tokens de salida por llamada. Alternativa a evaluar: **GPT-6 Luna** de OpenAI (`gpt-6-luna`, razonamiento `none`). Groq y Cloudflare siguen como adaptadores. Todos por `ChatProvider`; `AI_PROVIDER=auto` elige Gemini si hay clave. Sigue sin haber modelos en el computador de Chelo ni en el servidor.
- **Precios (USD por millón de tokens, revisados el 10/12/2026):** Gemini 2.5 Flash-Lite 0,10 entrada / 0,40 salida (audio 0,30), página oficial de precios. GPT-6 Luna 0,10 / 0,50 según fuentes de terceros (por confirmar en la página de OpenAI). Tabla en `src/ai/pricing.ts`; cada fila dice su fuente y si está verificada.
- **Riesgo de acceso:** según la página de modelos de Google, la familia 2.5 sigue vigente, pero el acceso queda limitado a quienes ya la usaban. Si una cuenta nueva no tiene acceso: `GEMINI_MODEL=gemini-3.1-flash-lite` (0,25 / 1,50; se apaga el 7/5/2027; no permite apagar el razonamiento, se usa `low`) o GPT-6 Luna, previa autorización.
- **Costo:** meta de Chelo, menos de $300 CLP al mes por usuario promedio. Estimación con 150 mensajes y 90 fotos al mes: ≈ USD 0,08 (≈ $75 CLP con dólar referencial de $950) en Flash-Lite. Es un supuesto: se medirá en el panel de consumo.
- **Presupuesto en el backend:** dos topes por mes calendario: el del proyecto (`AI_BUDGET_USD_MONTH`, USD 50) y el de cada persona (`AI_USER_BUDGET_CLP_MONTH`, $300 CLP). Al llegar a un tope no se llama al modelo: responde el motor y lo avisa. El gasto se reconstruye desde las métricas al reiniciar. El tope de AI Studio (USD 50) y las alertas de Cloud Billing son una segunda red (el tope de Google es experimental, se aplica con unos 10 minutos de atraso y el exceso se cobra).
- **Control interno (pedido de Chelo, 10/12/2026):** bloqueo de nuevas llamadas al llegar al tope interno mensual de **USD 50 estimados** (`AI_BUDGET_BLOCK_USD`, decisión de Chelo del 10/12/2026; antes se propuso USD 4 de 5), igual al tope de AI Studio; costo separado entre conversaciones y análisis de fotos; solicitudes idénticas de la misma persona dentro de 20 s (`AI_DEDUPE_SECONDS`) devuelven la misma respuesta sin volver a llamar ni guardarse dos veces; máximo 4 llamadas al modelo por mensaje (`AI_MAX_CALLS_PER_REQUEST`, tope 6) y como mucho un reintento por llamada; modelo configurable con `GEMINI_MODEL` sin tocar el código. Un modelo sin precio en la tabla se estima con un precio alto (USD 1 / 5 por millón) para que el bloqueo nunca quede ciego. Sin IA, todas las funciones nutricionales siguen operando con el motor.
- **Panel de consumo:** Perfil → Consumo de IA: presupuesto del mes, costo total, por solicitud, por usuario (anónimo) y proyectado al mes en USD y CLP, por modelo, por día, fotos, respaldos y errores. Solo desarrollo hasta tener rol de administrador (Etapa B).
- **Fotos:** el teléfono reduce la foto a 1024 px en JPEG (sin metadatos de ubicación) y la envía al backend, que la pasa al modelo **solo en esa llamada**; no se guarda en el servidor ni en el historial (D28). La IA identifica alimentos y gramos y llama a `estimar_comida_texto`; las kcal y macros las calcula el motor, y lo que no está en el catálogo se informa sin inventarle valores. Con un modelo que no ve fotos, el sistema pide la descripción en vez de adivinar.
- **Voz:** dictado con el reconocimiento de voz del dispositivo o navegador (D32): no se envía audio a la API de IA, solo el texto, que la persona ve antes de enviar. Ojo: Chrome envía el audio a servidores de Google para transcribirlo; Safari usa el reconocimiento de Apple. Audio directo al modelo queda para después, si hace falta.
- **Ahorro de tokens:** el historial que se envía son los últimos 6 mensajes, con los antiguos recortados a 400 caracteres; memoria en notas cortas; las reglas fijas van primero en las instrucciones para aprovechar la caché implícita de Gemini; y el sistema adelanta las herramientas obvias para responder en una sola llamada.
- **Privacidad (términos de la Gemini API vigentes desde el 23/3/2026):** en el nivel pagado, Google no usa prompts ni respuestas para mejorar sus productos y guarda registros por un tiempo limitado para detectar abusos. En el gratis sí los usa y pueden leerlos personas: **no usar el nivel gratis**. Los términos prohíben apps para menores de 18 años y el uso para consejo médico o práctica clínica: debe entrar en la revisión legal antes del piloto (D11). Hasta entonces `AI_DATA_MODE=ficticios` y `AI_VERIFIED_PROVIDERS` vacío.
- **Actualización 0.4.2 (prueba real en el Mac de Chelo, 10/12/2026):** `gemini-2.5-flash-lite` no está disponible para cuentas nuevas, así que el modelo por defecto pasa a **`gemini-3.1-flash-lite`** (USD 0,25 entrada / 1,50 salida por millón; se apaga el 7/5/2027). Gemini 3 no permite apagar el razonamiento (se usa `low`, configurable con `GEMINI_REASONING_EFFORT`) y **exige devolver la `thought_signature`** de cada llamada a herramienta: el adaptador la guarda y la reenvía tal cual, y en las llamadas que adelanta el sistema (que no generó el modelo) usa la firma comodín `skip_thought_signature_validator` que documenta Google. Las llamadas fallidas se cuentan en el costo con tokens de entrada estimados. Costo estimado con 3.1 y el mismo supuesto (150 mensajes y 90 fotos al mes): ≈ USD 0,29, unos $275 CLP al mes por usuario, contando razonamiento corto: **justo bajo la meta de $300**. Hay que medirlo en el panel y, si sube, probar `GEMINI_REASONING_EFFORT=minimal` o GPT-6 Luna.
- **Actualización 0.4.3:** tope de salida de 1.500 tokens para Gemini 3 (el razonamiento cuenta dentro del tope) y un reintento si la respuesta llega vacía. Las tendencias de progreso corporal vienen del motor (`tendencia_*`); la IA no interpreta cifras corporales.
- **Sin servicios extra:** no se activan Vertex AI, Grounding ni otras APIs de pago. No se abre cuenta en OpenAI sin autorización.

## ADR-013 Etapa B: cuentas con Better Auth y PostgreSQL con RLS

- **Fecha:** 11/12/2026 · **Estado:** Aceptada · **Origen:** Chelo aprobó la Etapa B tras probar la Etapa A con Gemini real
- **Base de datos:** PostgreSQL 17 en Docker (`docker-compose.yml`, solo escucha en 127.0.0.1). Migraciones SQL versionadas en `db/migrations` y aplicadas con `npm run db:migrate` (`scripts/db-migrate.mjs`, sin dependencias extra). Cambio respecto de ADR-000: se usa `pg` con SQL en vez de Prisma, para no sumar una dependencia grande; las tablas son pocas y las políticas RLS se escriben igual en SQL.
- **Aislamiento (D4):** los datos de cada persona (`app.memory_item`, `app.conversation_turn`, `app.ai_usage`) tienen RLS con `FORCE`. El servidor los lee y escribe con `asUser()`, que en cada transacción cambia al rol `eat4fun_app` (sin `BYPASSRLS`) y fija `app.user_id` con el usuario de la sesión. Probado contra PostgreSQL: otra persona no ve ni borra filas ajenas, la base rechaza escribir a nombre de otro y sin usuario no se ve nada. El panel de consumo lee el total con una función `security definer` que solo devuelve métricas sin contenido. En producción la app no debe conectarse como superusuario (pendiente para el despliegue).
- **Autenticación:** Better Auth 1.7.30 (MIT) con Google (OAuth, permisos `openid email profile`) y enlace mágico (10 minutos, un solo uso, token guardado con hash). Apple queda preparado y apagado (`APPLE_ENABLED=0`; requiere Apple Developer, USD 99/año, sin autorizar). Sesiones de 30 días en cookies httpOnly de Better Auth; límite de intentos activo.
- **Correo:** en desarrollo (`MAIL_MODE=local`) no se envía nada a internet: el enlace aparece en la terminal y en `/dev/correos`, que solo existe en desarrollo o en direcciones privadas (localhost o red local). El envío real (por ejemplo, Gmail de eat4funchile con contraseña de aplicación, gratis) queda para cuando Chelo lo apruebe.
- **Permisos en el servidor:** todas las pantallas con datos personales (`/hoy`, plan, asistente, perfil, anamnesis, personalidad, panel del gimnasio) verifican la sesión en el servidor y llevan a `/entrar`. Las API responden 401 sin sesión. El panel de consumo de IA es solo para `ADMIN_EMAILS` (correos o dominios); en desarrollo, si está vacío, lo ve cualquier sesión.
- **Cerrar sesión:** cierra la sesión de Better Auth y borra en el teléfono el almacenamiento local, las cachés de la PWA y los service workers. La memoria y la conversación quedan en la cuenta; "Olvidar todo" las borra.
- **Pendiente:** mover a Postgres los datos del prototipo que hoy viven en el teléfono (entrenamientos, comidas cambiadas, evaluaciones), retención de 90 días de conversaciones (D21), borrado de cuenta, correo real, y revisión de seguridad antes de usuarios reales.
