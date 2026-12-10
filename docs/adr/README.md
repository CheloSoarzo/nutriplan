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

- **Fecha:** 10/12/2026 · **Estado:** Aceptada para desarrollo local (Etapa A) · **Origen:** pedido de Chelo; propuesta técnica "eat4fun · IA real + login" (Claude Doc)
- **Decisión:** el asistente usa un modelo de lenguaje con **tool calling**. La IA interpreta y conversa; todos los números salen de herramientas del motor (`src/ai/tools.ts`). Un verificador (`src/ai/guard.ts`) compara cada número de la respuesta con los del contexto y las herramientas: si hay uno inventado, se reintenta una vez y si persiste se responde con los resúmenes del sistema. El vocabulario se filtra después de la IA con la misma matriz de la personalidad (D33). Riesgo clínico: respuesta fija del sistema, sin IA.
- **Proveedores intercambiables** (`src/ai/providers.ts`, `AI_PROVIDER` en `.env.local`): `auto` (Ollama si está corriendo, si no simulado), `ollama`, `groq`, `gemini`, `cloudflare`, `mock`. Todos por el formato compatible con OpenAI con `fetch`: sin SDK ni dependencias nuevas. Desarrollo por defecto: **Ollama + qwen3:8b** (Apache-2.0; qwen3:4b para equipos con 8 GB).
- **Privacidad:** a la IA va solo el contexto mínimo del día; nunca la anamnesis ni datos de identificación. Los proveedores en la nube requieren el permiso explícito "Permitir IA en la nube" (apagado por defecto) y, en desarrollo, solo datos ficticios. Planes gratis de Gemini y Mistral pueden usar los datos para entrenar: no se usan con datos reales. Las claves solo se leen en el servidor y nunca se versionan (`.env*` en `.gitignore`, `.env.example` sin valores).
- **Acciones:** los cambios de comida y entrenamientos los propone la IA, los calcula el motor y los aplica la persona con un toque. En el prototipo los cambios se guardan en el navegador; desde la Etapa B, en la base de datos.
- **Pendiente:** benchmark con preguntas reales en español de Chile para elegir modelo local, streaming de respuestas, voz con el reconocimiento del dispositivo (D32), y validación nutricional de los textos (D9, D10).

