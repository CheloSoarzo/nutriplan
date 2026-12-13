# EAT4FUN — Informe de la fase D (0.9.1)

13-12-2026 · Rama `claude/project-thread-rnp1ff` (PR 9, borrador) · **No desplegado, no unido a main, sin cambios en
producción, sin cobros, sin contratar servicios, sin Gemini real ni aumento del presupuesto de IA, sin apps
nativas publicadas, sin funcionalidades principales nuevas. La fase E no se inició.**

## 1. Resumen

| Bloque | Resultado |
| --- | --- |
| D1 · Correcciones C4 | Causas generales corregidas en los generadores de compras, meal prep y PDF; pruebas de regresión con grupos de 2 y 4 |
| D1 · Identidad visual | Tokens centralizados (CSS + TS con prueba de coincidencia y contraste), Inter local, logo oficial sin cambios |
| D2 · Multiplataforma | Escritorio con barra lateral y barra superior (sin barra inferior), tablet, teléfono; panel con datos reales; centro de progreso; calendario semanal con panel lateral; centro de documentos; asistente lateral; PWA revisada |
| D2 · Rendimiento | PDF familiar mensual de ~6,1 s a ~0,44 s; causa probable de fallas E2E con 4 procesos eliminada |
| D3 · Sitio público | Landing en `/`, planes desde la configuración central (sin contratación), «Nuestra ciencia» con 11 referencias reales, preguntas frecuentes, SEO (robots, sitemap, metadatos) |
| D3 · Otros | Onboarding reanudable, límite de intentos de invitación en PostgreSQL (022), estudio App Store/Google Play, accesibilidad 0 hallazgos axe |
| Pruebas | 431 unitarias (PG16 y PG17) · 113 E2E (PG16 y PG17, 4 procesos) · 0 tokens de Gemini |

## 2. Inventario de cambios

**Commits:** 0d1c24e (D1 correcciones C4), 9ef182f (sistema visual, escritorio/tablet, progreso, calendario,
documentos, PWA), 6984cca (un solo `main`, service worker), 784858c (PDF ~6 s → ~0,4 s), 4c56420 (landing, planes,
ciencia, SEO, capturas), 090034b (onboarding reanudable, 022, kcal de líquidos, accesibilidad onboarding) y el
commit de cierre de la fase con accesibilidad, documentos y versión 0.9.1.

**Migración nueva:** `022_invite_attempts.sql` (tabla `app.invite_attempt`, RLS: cada persona ve e inserta solo lo
suyo, no puede borrar; política para `eat4fun_web` si existe). Probada en PG16 y PG17.

**Pantallas nuevas o rehechas:** `/` (landing), `/ciencia`, `/plan/semana` (calendario semanal), `/documentos`,
`/progreso` (centro de progreso), `/ajustes/instalar`, `/sin-conexion`, estructura `AppShell` (barra lateral, barra
superior con selector Personal/Grupo, panel del asistente). `robots.txt`, `sitemap.xml`, `manifest` actualizado.

**API nueva:** `GET /api/progress?from&to` (solo agregados de lo registrado por la persona, con RLS).

## 3. Correcciones de C4 (D1) — causas generales

| Hallazgo | Causa | Corrección general | Prueba |
| --- | --- | --- | --- |
| PDF de refrigerador/supermercado decía «por persona» con totales del grupo | Texto fijo en el generador | `amountsBasis()` según el contexto (persona o grupo) en todos los formatos; encabezado «Total grupo» | d1: texto de los 4 formatos con 2 y 4 integrantes |
| Papa al horno y papa cruda en líneas separadas | Faltaba la equivalencia cocido→crudo de muchos alimentos | Mapa `crudo_de` ampliado (papas, legumbres, carnes, mariscos, cuscús, huevo pochado, hamburguesa…) | d1: todo lo cocido de las recetas tiene equivalencia o está declarado listo |
| Meal prep: 1 porción en vez de 2 en la distribución | El meal prep no sumaba las porciones de cada integrante | `servings` por comida en minutas de grupo; porciones = suma | d1: 2 y 4 integrantes |
| Instrucciones con cantidades fijas (huevos del charquicán) | Recetas escritas con números | Instrucciones reescritas sin cantidades fijas; las cantidades salen solo de la tabla escalada | d1: expresión regular sobre todas las instrucciones |
| Humitas, puré, ensalada chilena en compras como si fueran productos | Sin distinción preparación/producto | Sección `compra`: productos listos (pan, empanadas…) y desglose de preparaciones caseras | d1 |
| Corvina asumida desde «sea bass» USDA | Nombre chileno asignado a un registro extranjero | Renombrado a «pescado blanco tipo lubina»; lechuga costina = romana (corregido cruce con iceberg) | d1 |
| Páginas de PDF casi vacías | Paginación sin mirar la última página | Simulación previa y compactación (94/88/82 %) si la última página queda < 30 % | d1: ninguna página con < 10 líneas |
| kcal de líquidos distinta entre minuta y diario (encontrado en esta fase) | La minuta trataba ml como gramos | Densidad USDA (g/ml) también en la minuta | d1 + c2 |

Privacidad: los PDF de grupo muestran totales para cocinar y, por persona, solo lo que cada integrante autorizó
(motor de C4 sin cambios). PDF de ejemplo con integrantes ficticios en `ejemplos-pdf/`.

## 4. Identidad y sistema visual

Ver `docs/diseno/sistema-visual.md`. Logo oficial sin cambios ni variantes. Negro, blanco y verde lima corporativo;
Inter; radios 16/24/28; íconos lucide uniformes; textos en español de Chile, 24 h, $ con punto de miles. Contraste AA
de todos los colores de texto comprobado por prueba.

## 5. Experiencia multiplataforma

- **Teléfono (< 768):** barra inferior conservada; zonas seguras; sin desplazamiento horizontal desde 320 px.
- **Tablet (768–1023):** barra inferior más ancha, grillas de 2 columnas, calendario completo en horizontal y vertical.
- **Computador (≥ 1024):** barra lateral con secciones Resumen, Diario, Mi minuta, Calendario, Progreso, Modo vida
  real, Comamos juntos, Compras, Despensa, Meal prep, Presupuesto, Documentos y Ajustes; barra superior con selector
  Personal/Grupo, asistente, semana y ajustes; sin barra inferior. No hay notificaciones porque no existen.
- **Resumen de escritorio:** solo datos reales (comidas, energía, agua, próximos días, último peso); estados vacíos
  útiles; ningún gráfico ficticio.
- **Centro de progreso:** 7 d / 30 d / 90 d / 6 m / 1 año / personalizado; energía y macronutrientes (solo días con
  registro), hidratación, entrenamientos, peso (tendencia solo con ≥ 3 mediciones en ≥ 14 días), composición
  corporal registrada; comparación con el período anterior solo con datos suficientes; colores neutros; sin
  interpretación diagnóstica.
- **Calendario semanal:** 7 días desde hoy, panel lateral con el detalle de la comida y las mismas operaciones de la
  minuta (con sus confirmaciones, restricciones y versiones).
- **Documentos:** detallado, compacto, refrigerador, supermercado, meal prep y los del grupo; vista previa, blanco y
  negro, QR opcional, descarga, impresión, versiones anteriores; indicador de progreso, botones bloqueados durante la
  generación (una sola petición por doble clic) y `Cache-Control: no-store`.
- **Asistente:** panel lateral en escritorio; mismo asistente sin IA para pedidos resolubles localmente. **No se
  activó Gemini ni se simularon respuestas del proveedor.**

Capturas en `capturas/` (escritorio 1440 y 1920, oscuro, tablet vertical y horizontal, teléfono, progreso,
calendario, documentos, asistente, landing y ciencia).

## 6. Sitio público (D3)

- Landing con encabezado (logo, Cómo funciona, Funcionalidades, Planes, Ciencia, Preguntas frecuentes, «Ir a la app»),
  héroe «Comer bien no debería complicarte la vida.», CTAs «Conoce eat4fun» e «Ir a la app», propuesta de valor,
  12 funcionalidades que existen hoy, capturas reales con la **cuenta de demostración «Cuenta demo»** (identificada
  en pantalla), planes, ciencia y 8 preguntas frecuentes.
- **Sin** testimonios, usuarios, valoraciones, resultados clínicos ni cifras comerciales; sin anunciar App Store ni
  Google Play; una prueba E2E revisa que no aparezcan las frases prohibidas.
- **Planes** leídos de `commercial_config`: Individual $5.000, Dúo $7.990, Familia $12.990 al mes. Con
  `salesEnabled: false` se muestran como propuesta, «Aún no disponible para contratar», sin botones ni enlaces de
  compra. Mercado Pago no se tocó.
- **Nuestra ciencia** (`/ciencia`, fuente `src/core/science.ts`): Mifflin-St Jeor 1990; ACSM/AND/DC 2016; ISSN
  proteína 2017; Burke y cols. 2011; Jeukendrup 2014; IOM DRI 2005; FAO 2003 (factores 4/4/9); USDA FoodData
  Central; USDA FSIS (temperaturas y sobras); OMS «Cinco claves». Cada una con autoría, título, año, fuente, DOI o
  enlace y la función de eat4fun que respalda. Verificadas el 13-12-2026. Declara que **no hay validación clínica**.
- **SEO:** títulos y descripciones, Open Graph, canónicos, `lang="es"`, `robots.txt` que excluye la app y la API,
  `sitemap.xml` solo con páginas públicas.

## 7. Onboarding

Las preguntas esenciales no cambiaron. Nuevo: si se interrumpe, una cuenta nueva retoma en el mismo paso con lo
elegido (objetivo, deportes, preferencias, nombre…). El borrador vive solo en `sessionStorage` y **no incluye
estatura, peso, condiciones de salud ni alergias**: no se guardan en el dispositivo ni en el servidor antes del
consentimiento (se pide volver a escribirlos y se explica por qué). Lo ya guardado en la cuenta (consentimientos,
perfil) lo retoma el servidor como antes. Consentimientos intactos.

## 8. Accesibilidad, rendimiento, PWA y compatibilidad

Ver `docs/fase-d-calidad.md`. En breve: axe WCAG 2.2 AA con 0 hallazgos en 72 combinaciones; PDF familiar mensual
0,44 s en el contenedor; service worker sin datos personales; Firefox, WebKit y dispositivos reales **no
verificados**.

## 9. App Store y Google Play

Ver `docs/fase-d-apps-nativas.md`. Recomendación: misma arquitectura web + Capacitor cuando se decida; requisito
previo: definir el cobro dentro de las apps (Apple exige compras integradas para suscripciones digitales en Chile;
Mercado Pago no puede asumirse dentro de iOS). No se publicó ni contrató nada.

## 10. Pruebas

| Suite | PG16 | PG17 |
| --- | --- | --- |
| Unitarias + base de datos (vitest) | 431/431 | 431/431 |
| E2E (Playwright, Chromium, 4 procesos) | 113/113 | 113/113 |

Nuevas: `src/core/d1.test.ts` (14), `src/design/tokens.test.ts` (4), regresión de límite de invitaciones en
`c4.db.test.ts`, `tests/e2e/d.spec.ts` (escritorio, tablet, teléfono, oscuro, teclado, anchos 320–1920, PWA,
onboarding), `tests/e2e/landing.spec.ts` (landing, ciencia, SEO, capturas), `tests/e2e/a11y.spec.ts` (axe). Ninguna
prueba se eliminó ni se debilitó.

## 11. Riesgos y bloqueos de lanzamiento (siguen vigentes)

- Revisión del servidor de producción (rol de conexión, grants de `eat4fun_web`, `AI_VERIFIED_PROVIDERS`) y
  **respaldo verificado antes de aplicar las migraciones 007–022**.
- Mudanza de datos a Santiago con plan aprobado; copia externa de respaldos (R2 sin contratar).
- Revisión legal de privacidad y términos; revisión nutricional profesional de las reglas.
- Gemini real no verificado con las fases B–D.
- Cobros no habilitados (`salesEnabled: false`).
- Pruebas en Safari/WebKit, Firefox y dispositivos reales; auditoría manual de accesibilidad con lectores de pantalla.
- Peso de la landing (capturas y JavaScript compartido) a revisar con mediciones de producción.
- Inferencia dentro del grupo (de C4): totales y variantes pueden dejar deducir restricciones; se explica en pantalla.

## 12. Entregables

`/mnt/project-files/eat4fun-fase-d/`: `EAT4FUN_FASE_D_INFORME.md` (este informe), `SISTEMA_VISUAL.md`,
`CALIDAD_ACCESIBILIDAD_RENDIMIENTO_PWA.md`, `ESTUDIO_APP_STORE_GOOGLE_PLAY.md`, `capturas/`, `ejemplos-pdf/` (PDF de
grupo de 2 y 4 integrantes ficticios: detallado, refrigerador, supermercado, compacto y meal prep), `accesibilidad/`
(resultados axe). En el repositorio: `CHANGELOG.md`, versión `0.9.1`, migración 022, documentos en `docs/`.
